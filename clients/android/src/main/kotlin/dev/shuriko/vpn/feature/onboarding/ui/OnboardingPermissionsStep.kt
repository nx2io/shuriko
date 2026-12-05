package dev.shuriko.vpn.feature.onboarding.ui

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.net.VpnService
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.NotificationsActive
import androidx.compose.material.icons.outlined.VpnKey
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.components.ShurikoActionButton
import dev.shuriko.vpn.core.ui.components.ShurikoButtonStyle
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

@Composable
internal fun OnboardingPermissionsStep(
    activity: Activity,
    vpnGranted: Boolean,
    vpnDeclined: Boolean,
    notificationsGranted: Boolean,
    notificationsDeclined: Boolean,
    onSyncInitialPermissions: (vpnGranted: Boolean, notificationsGranted: Boolean) -> Unit,
    onVpnPermissionResult: (Boolean) -> Unit,
    onNotificationPermissionResult: (Boolean) -> Unit,
    onContinue: () -> Unit,
    onSkip: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    LaunchedEffect(activity) {
        val alreadyVpnPrepared = runCatching { VpnService.prepare(activity) == null }.getOrDefault(false)
        val alreadyNotifGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            true
        }
        onSyncInitialPermissions(alreadyVpnPrepared, alreadyNotifGranted)
    }

    val vpnPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult(),
    ) { result ->
        onVpnPermissionResult(result.resultCode == Activity.RESULT_OK)
    }

    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        onNotificationPermissionResult(granted)
    }

    val requestVpnPermission: () -> Unit = {
        val prepareIntent = runCatching { VpnService.prepare(activity) }.getOrNull()
        if (prepareIntent == null) {
            val confirmed = runCatching { VpnService.prepare(activity) == null }.getOrDefault(false)
            onVpnPermissionResult(confirmed)
        } else {
            runCatching { vpnPermissionLauncher.launch(prepareIntent) }
                .onFailure { onVpnPermissionResult(false) }
        }
    }

    val requestNotificationPermission: () -> Unit = {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val alreadyGranted = ContextCompat.checkSelfPermission(
                activity,
                Manifest.permission.POST_NOTIFICATIONS,
            ) == PackageManager.PERMISSION_GRANTED
            if (alreadyGranted) {
                onNotificationPermissionResult(true)
            } else {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        } else {
            onNotificationPermissionResult(true)
        }
    }

    BoxWithConstraints(
        modifier = Modifier.fillMaxSize(),
    ) {
        val viewportHeight = maxHeight
        val isCompactHeight = viewportHeight < 640.dp
        val subtitleToCardsGap = if (isCompactHeight) dimens.sectionGap else dimens.blockGap

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState()),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = viewportHeight)
                    .padding(
                        horizontal = dimens.screenHorizontal,
                        vertical = dimens.md,
                    ),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = stringResource(R.string.onboarding_perms_title),
                        style = MaterialTheme.typography.displaySmall,
                        color = colors.textPrimary,
                    )

                    Spacer(Modifier.height(dimens.sm))

                    Text(
                        text = stringResource(R.string.onboarding_perms_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        color = colors.textSecondary,
                    )

                    Spacer(Modifier.height(subtitleToCardsGap))

                    Column(verticalArrangement = Arrangement.spacedBy(dimens.cardGap)) {
                        PermissionExplanationCard(
                            icon = Icons.Outlined.VpnKey,
                            title = stringResource(R.string.onboarding_perm_vpn_title),
                            description = stringResource(R.string.onboarding_perm_vpn_desc),
                            actionLabel = stringResource(R.string.onboarding_perm_vpn_cta),
                            granted = vpnGranted,
                            declined = vpnDeclined,
                            buttonTestTag = "onboarding_allow_vpn_button",
                            onRequest = requestVpnPermission,
                        )

                        PermissionExplanationCard(
                            icon = Icons.Outlined.NotificationsActive,
                            title = stringResource(R.string.onboarding_perm_notif_title),
                            description = stringResource(R.string.onboarding_perm_notif_desc),
                            actionLabel = stringResource(R.string.onboarding_perm_notif_cta),
                            granted = notificationsGranted,
                            declined = notificationsDeclined,
                            buttonTestTag = "onboarding_allow_notifications_button",
                            onRequest = requestNotificationPermission,
                        )
                    }
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = dimens.blockGap),
                ) {
                    ShurikoActionButton(
                        text = stringResource(R.string.onboarding_perm_continue),
                        onClick = onContinue,
                        style = ShurikoButtonStyle.HERO_PRIMARY,
                        modifier = Modifier.testTag("onboarding_permissions_continue_button"),
                    )

                    Spacer(Modifier.height(dimens.xs))

                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        ShurikoActionButton(
                            text = stringResource(R.string.onboarding_perm_skip),
                            onClick = onSkip,
                            style = ShurikoButtonStyle.QUIET_TEXT,
                            fullWidth = false,
                            modifier = Modifier.testTag("onboarding_permissions_skip_button"),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PermissionExplanationCard(
    icon: ImageVector,
    title: String,
    description: String,
    actionLabel: String,
    granted: Boolean,
    declined: Boolean,
    buttonTestTag: String,
    onRequest: () -> Unit,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens
    val accent = if (granted) colors.emerald else colors.crimsonBright
    val container = if (granted) colors.emeraldContainer else colors.crimsonContainer

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .background(colors.surface)
            .border(
                width = dimens.hairlineBorder,
                color = if (granted) colors.emerald.copy(alpha = 0.45f) else colors.border,
                shape = MaterialTheme.shapes.medium,
            )
            .padding(dimens.cardPaddingLarge),
        verticalArrangement = Arrangement.spacedBy(dimens.md),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(container.copy(alpha = if (colors.isDark) 0.72f else 0.95f))
                    .border(
                        width = dimens.hairlineBorder,
                        color = accent.copy(alpha = 0.35f),
                        shape = MaterialTheme.shapes.small,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = accent,
                    modifier = Modifier.size(20.dp),
                )
            }

            Spacer(Modifier.width(dimens.xl))

            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleMedium,
                    color = colors.textPrimary,
                )
                Spacer(Modifier.height(dimens.xs))
                Text(
                    text = description,
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.textSecondary,
                )
            }
        }

        if (granted) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(dimens.sm),
            ) {
                Icon(
                    imageVector = Icons.Outlined.CheckCircle,
                    contentDescription = null,
                    tint = colors.emerald,
                    modifier = Modifier.size(18.dp),
                )
                Text(
                    text = stringResource(R.string.onboarding_perm_status_granted),
                    style = MaterialTheme.typography.labelLarge,
                    color = colors.emerald,
                )
            }
        } else {
            if (declined) {
                Text(
                    text = stringResource(R.string.onboarding_perm_status_denied),
                    style = MaterialTheme.typography.bodySmall,
                    color = colors.amber,
                )
            }
            ShurikoActionButton(
                text = actionLabel,
                onClick = onRequest,
                style = ShurikoButtonStyle.SECONDARY_OUTLINED,
                modifier = Modifier.testTag(buttonTestTag),
            )
        }
    }
}
