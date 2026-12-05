const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const CAMEL_TO_KEBAB_SVG = {
  accentHeight: 'accent-height',
  alignmentBaseline: 'alignment-baseline',
  arabicForm: 'arabic-form',
  baselineShift: 'baseline-shift',
  capHeight: 'cap-height',
  clipPath: 'clip-path',
  clipRule: 'clip-rule',
  colorInterpolation: 'color-interpolation',
  colorInterpolationFilters: 'color-interpolation-filters',
  colorProfile: 'color-profile',
  colorRendering: 'color-rendering',
  dominantBaseline: 'dominant-baseline',
  enableBackground: 'enable-background',
  fillOpacity: 'fill-opacity',
  fillRule: 'fill-rule',
  floodColor: 'flood-color',
  floodOpacity: 'flood-opacity',
  fontFamily: 'font-family',
  fontSize: 'font-size',
  fontSizeAdjust: 'font-size-adjust',
  fontStretch: 'font-stretch',
  fontStyle: 'font-style',
  fontVariant: 'font-variant',
  fontWeight: 'font-weight',
  glyphName: 'glyph-name',
  glyphOrientationHorizontal: 'glyph-orientation-horizontal',
  glyphOrientationVertical: 'glyph-orientation-vertical',
  horizAdvX: 'horiz-adv-x',
  horizOriginX: 'horiz-origin-x',
  imageRendering: 'image-rendering',
  letterSpacing: 'letter-spacing',
  lightingColor: 'lighting-color',
  markerEnd: 'marker-end',
  markerMid: 'marker-mid',
  markerStart: 'marker-start',
  overlinePosition: 'overline-position',
  overlineThickness: 'overline-thickness',
  paintOrder: 'paint-order',
  panose1: 'panose-1',
  pointerEvents: 'pointer-events',
  renderingIntent: 'rendering-intent',
  shapeRendering: 'shape-rendering',
  stopColor: 'stop-color',
  stopOpacity: 'stop-opacity',
  strikethroughPosition: 'strikethrough-position',
  strikethroughThickness: 'strikethrough-thickness',
  strokeDasharray: 'stroke-dasharray',
  strokeDashoffset: 'stroke-dashoffset',
  strokeLinecap: 'stroke-linecap',
  strokeLinejoin: 'stroke-linejoin',
  strokeMiterlimit: 'stroke-miterlimit',
  strokeOpacity: 'stroke-opacity',
  strokeWidth: 'stroke-width',
  textAnchor: 'text-anchor',
  textDecoration: 'text-decoration',
  textRendering: 'text-rendering',
  underlinePosition: 'underline-position',
  underlineThickness: 'underline-thickness',
  unicodeBidi: 'unicode-bidi',
  unicodeRange: 'unicode-range',
  unitsPerEm: 'units-per-em',
  vAlphabetic: 'v-alphabetic',
  vHanging: 'v-hanging',
  vIdeographic: 'v-ideographic',
  vMathematical: 'v-mathematical',
  vectorEffect: 'vector-effect',
  vertAdvY: 'vert-adv-y',
  vertOriginX: 'vert-origin-x',
  vertOriginY: 'vert-origin-y',
  wordSpacing: 'word-spacing',
  writingMode: 'writing-mode',
  xHeight: 'x-height',
}

const BOOLEAN_ATTRIBUTES = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'checked',
  'controls',
  'default',
  'defer',
  'disabled',
  'formnovalidate',
  'hidden',
  'inert',
  'ismap',
  'itemscope',
  'loop',
  'multiple',
  'muted',
  'nomodule',
  'novalidate',
  'open',
  'playsinline',
  'readonly',
  'required',
  'reversed',
  'selected',
])

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function serializeStyleObject(styleObj) {
  if (typeof styleObj === 'string') return styleObj
  if (!styleObj || typeof styleObj !== 'object') return ''
  return Object.entries(styleObj)
    .filter(([, val]) => val !== undefined && val !== null && val !== '')
    .map(([key, val]) => {
      const kebab = key.startsWith('--') ? key : key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
      return `${kebab}: ${val};`
    })
    .join(' ')
}

export function renderChildren(children) {
  if (children === null || children === undefined || children === false || children === true) {
    return ''
  }
  if (typeof children === 'function') {
    return renderChildren(children())
  }
  if (Array.isArray(children)) {
    return children.map(renderChildren).join('')
  }
  if (typeof children === 'object') {
    if (children.__vnode) {
      return evaluateVNode(children)
    }
    if (children.__html !== undefined) {
      return String(children.__html)
    }
  }
  return escapeHtml(children)
}

function evaluateVNode(vnode) {
  const { type, props } = vnode
  const safeProps = props || {}

  if (typeof type === 'function') {
    const res = type(safeProps)
    return renderChildren(res)
  }

  const tag = String(type)
  const attrs = []
  let innerHtmlOverride = null

  for (const [rawKey, value] of Object.entries(safeProps)) {
    if (
      rawKey === 'children' ||
      rawKey === 'key' ||
      value === undefined ||
      value === null ||
      value === false
    ) {
      continue
    }

    if (rawKey === 'dangerouslySetInnerHTML') {
      if (value && typeof value === 'object' && value.__html !== undefined) {
        innerHtmlOverride = String(value.__html)
      }
      continue
    }

    const attrName =
      rawKey === 'className'
        ? 'class'
        : rawKey === 'htmlFor'
          ? 'for'
          : CAMEL_TO_KEBAB_SVG[rawKey] || rawKey

    if (attrName === 'style' && typeof value === 'object') {
      const cssText = serializeStyleObject(value)
      if (cssText) {
        attrs.push(`style="${escapeHtml(cssText)}"`)
      }
      continue
    }

    if (value === true && BOOLEAN_ATTRIBUTES.has(attrName.toLowerCase())) {
      attrs.push(attrName)
      continue
    }

    attrs.push(`${attrName}="${escapeHtml(value)}"`)
  }

  const openTag = attrs.length > 0 ? `<${tag} ${attrs.join(' ')}>` : `<${tag}>`

  if (VOID_ELEMENTS.has(tag.toLowerCase())) {
    return openTag
  }

  const body = innerHtmlOverride !== null ? innerHtmlOverride : renderChildren(safeProps.children)

  return `${openTag}${body}</${tag}>`
}

export function Fragment(props) {
  return { __html: renderChildren(props?.children) }
}

export function rawHtml(htmlString) {
  return { __html: String(htmlString || '') }
}

/**
 * Returns a lazy VNode descriptor so parent Providers (e.g. WaitlistContext, TabsContext) always
 * push context state BEFORE child components are evaluated, whether compiled by Bun's native
 * `react-jsx` transform or `jsx-loader.mjs`.
 */
export function jsx(type, props) {
  return {
    __vnode: true,
    type,
    props: props || {},
  }
}

export const jsxs = jsx
export const jsxDEV = jsx

export function renderToHtmlDocument(vnode) {
  const htmlBody = renderChildren(vnode)
  return `<!doctype html>\n${htmlBody}`
}
