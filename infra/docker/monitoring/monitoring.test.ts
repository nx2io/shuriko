import { describe, expect, test } from 'bun:test'

import { readInfraFile, readInfraJson, readInfraYaml } from '../../test-helpers'

type PrometheusConfig = {
  global?: { scrape_interval?: string }
  rule_files?: string[]
  scrape_configs?: Array<{
    job_name: string
    metrics_path?: string
    scheme?: string
    authorization?: { type?: string; credentials?: string; credentials_file?: string }
    static_configs?: Array<{ targets?: string[] }>
  }>
}

type RulesConfig = {
  groups?: Array<{
    name: string
    interval?: string
    rules: Array<{ record: string; expr: string }>
  }>
}

type GrafanaDashboard = {
  uid: string
  title: string
  schemaVersion: number
  panels: Array<{
    id: number
    type: string
    datasource?: { type?: string; uid?: string }
    targets?: Array<{
      refId: string
      datasource?: { type?: string; uid?: string }
      expr?: string
    }>
  }>
}

describe('monitoring configs (Prometheus, Rules, Loki, Alloy, Grafana)', () => {
  test('prometheus.yml and prometheus.server.yml define api and bearer-authenticated node scrape jobs', () => {
    const dev = readInfraYaml<PrometheusConfig>('docker/monitoring/prometheus/prometheus.yml')
    expect(dev.global?.scrape_interval).toBe('30s')
    expect(dev.rule_files).toEqual(['/etc/prometheus/rules.yml'])

    const devJobs = new Map((dev.scrape_configs ?? []).map((j) => [j.job_name, j]))
    expect(devJobs.get('api')?.metrics_path).toBe('/metrics')
    expect(devJobs.get('api')?.static_configs?.[0]?.targets).toEqual(['api:3000'])
    expect(devJobs.get('node')?.authorization?.type).toBe('Bearer')
    expect(devJobs.get('node')?.authorization?.credentials).toBe('dev-node-secret')
    expect(devJobs.get('node')?.static_configs?.[0]?.targets).toEqual(['node:3001'])

    const server = readInfraYaml<PrometheusConfig>('docker/monitoring/prometheus/prometheus.server.yml')
    expect(server.rule_files).toEqual(['/etc/prometheus/rules.yml'])
    const srvJobs = new Map((server.scrape_configs ?? []).map((j) => [j.job_name, j]))
    expect(srvJobs.get('node')?.scheme).toBe('https')
    expect(srvJobs.get('node')?.authorization?.type).toBe('Bearer')
    expect(srvJobs.get('node')?.authorization?.credentials_file).toBe('/etc/prometheus/node-metrics-token')
  })

  test('rules.yml defines VPN recording rules with zero PII label dimensions', () => {
    const rulesDoc = readInfraYaml<RulesConfig>('docker/monitoring/prometheus/rules.yml')
    const vpnGroup = rulesDoc.groups?.find((g) => g.name === 'vpn')
    expect(vpnGroup).toBeDefined()

    const names = (vpnGroup?.rules ?? []).map((r) => r.record)
    expect(names).toEqual([
      'vpn:http_requests:rate5m',
      'vpn:http_requests_by_route:rate5m',
      'vpn:http_error_ratio5m',
      'vpn:peers:sum',
    ])

    for (const rule of vpnGroup?.rules ?? []) {
      expect(rule.expr.length).toBeGreaterThan(0)
      expect(rule.expr).not.toMatch(/\b(ip|client_ip|email|uid|user_id|token|wg_public_key)\b/)
    }
  })

  test('loki-config.yml configures TSDB v13 with 168h retention and compactor enabled', () => {
    const loki = readInfraYaml<{
      auth_enabled: boolean
      server: { http_listen_port: number; grpc_listen_port: number }
      schema_config: { configs: Array<{ store: string; schema: string }> }
      limits_config: { retention_period: string }
      compactor: { retention_enabled: boolean }
    }>('docker/monitoring/loki/loki-config.yml')

    expect(loki.auth_enabled).toBe(false)
    expect(loki.server.http_listen_port).toBe(3100)
    expect(loki.schema_config.configs[0]?.store).toBe('tsdb')
    expect(loki.schema_config.configs[0]?.schema).toBe('v13')
    expect(loki.limits_config.retention_period).toBe('168h')
    expect(loki.compactor.retention_enabled).toBe(true)
  })

  test('alloy config.alloy scrapes Docker stdout/stderr to Loki with minimal non-PII labels', () => {
    const alloy = readInfraFile('docker/monitoring/alloy/config.alloy')
    expect(alloy).toContain('unix:///var/run/docker.sock')
    expect(alloy).toContain('http://loki:3100/loki/api/v1/push')
    expect(alloy).toContain('target_label  = "service"')
    expect(alloy).toContain('target_label  = "container"')
    expect(alloy).toContain('target_label  = "project"')
    expect(alloy).toContain('target_label  = "stream"')
    expect(alloy).not.toMatch(/remote_addr|x-forwarded-for|authorization|email/i)
  })

  test('Grafana provisioning YAML and dashboard JSON files cross-reference valid datasources and recording rules', () => {
    const dashProv = readInfraYaml<{
      apiVersion: number
      providers: Array<{ name: string; options: { path: string } }>
    }>('docker/monitoring/grafana/provisioning/dashboards/dashboards.yml')
    expect(dashProv.apiVersion).toBe(1)
    expect(dashProv.providers[0]?.options.path).toBe('/var/lib/grafana/dashboards')

    const promDs = readInfraYaml<{ datasources: Array<{ uid: string; type: string; url: string; isDefault: boolean }> }>(
      'docker/monitoring/grafana/provisioning/datasources/prometheus.yml',
    )
    const lokiDs = readInfraYaml<{ datasources: Array<{ uid: string; type: string; url: string }> }>(
      'docker/monitoring/grafana/provisioning/datasources/loki.yml',
    )
    const validDatasourceUids = new Set([
      promDs.datasources[0]?.uid,
      lokiDs.datasources[0]?.uid,
    ])
    expect(validDatasourceUids).toEqual(new Set(['prometheus', 'loki']))
    expect(promDs.datasources[0]?.isDefault).toBe(true)

    const rulesDoc = readInfraYaml<RulesConfig>('docker/monitoring/prometheus/rules.yml')
    const definedRecords = new Set(
      (rulesDoc.groups ?? []).flatMap((g) => g.rules.map((r) => r.record)),
    )

    const vpnDash = readInfraJson<GrafanaDashboard>('docker/monitoring/grafana/dashboards/vpn.json')
    const logsDash = readInfraJson<GrafanaDashboard>('docker/monitoring/grafana/dashboards/vpn-logs.json')

    expect(vpnDash.uid).toBe('vpn-overview')
    expect(logsDash.uid).toBe('vpn-logs')
    expect(vpnDash.schemaVersion).toBe(39)
    expect(logsDash.schemaVersion).toBe(39)
    expect(vpnDash.panels.length).toBeGreaterThan(0)
    expect(logsDash.panels.length).toBeGreaterThan(0)

    for (const dash of [vpnDash, logsDash]) {
      for (const panel of dash.panels) {
        if (panel.datasource?.uid) {
          expect(validDatasourceUids.has(panel.datasource.uid)).toBe(true)
        }
        for (const target of panel.targets ?? []) {
          if (target.datasource?.uid) {
            expect(validDatasourceUids.has(target.datasource.uid)).toBe(true)
          }
          if (target.expr?.startsWith('vpn:')) {
            expect(definedRecords.has(target.expr), `unknown recording rule ${target.expr}`).toBe(true)
          }
        }
      }
    }
  })
})
