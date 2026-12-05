package dev.shuriko.vpn.core.ui.components

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Standard confirmation modal built on [ShurikoAnimatedModal].
 */
@Composable
fun ShurikoConfirmModal(
    visible: Boolean,
    title: String,
    message: String,
    confirmText: String,
    dismissText: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    confirmTestTag: String,
    dismissTestTag: String,
    actionsOnLeftInOppositeOrder: Boolean = false,
    @DrawableRes headerIconRes: Int? = null,
    headerIconTestTag: String? = null,
) {
    val colors = ShurikoTheme.colors
    val dimens = ShurikoTheme.dimens

    ShurikoAnimatedModal(
        visible = visible,
        onDismissRequest = onDismiss,
        title = title,
        headerIconRes = headerIconRes,
        headerIconTestTag = headerIconTestTag,
        actionsArrangement = if (actionsOnLeftInOppositeOrder) {
            Arrangement.spacedBy(dimens.sm, Alignment.Start)
        } else {
            Arrangement.spacedBy(dimens.sm, Alignment.End)
        },
        content = {
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = colors.textSecondary,
            )
        },
        actions = {
            if (actionsOnLeftInOppositeOrder) {
                ShurikoModalActionButton(
                    text = confirmText,
                    onClick = onConfirm,
                    style = ShurikoModalButtonStyle.PRIMARY,
                    modifier = Modifier.testTag(confirmTestTag),
                )

                ShurikoModalActionButton(
                    text = dismissText,
                    onClick = onDismiss,
                    style = ShurikoModalButtonStyle.OUTLINED,
                    modifier = Modifier.testTag(dismissTestTag),
                )
            } else {
                ShurikoModalActionButton(
                    text = dismissText,
                    onClick = onDismiss,
                    style = ShurikoModalButtonStyle.OUTLINED,
                    modifier = Modifier.testTag(dismissTestTag),
                )

                ShurikoModalActionButton(
                    text = confirmText,
                    onClick = onConfirm,
                    style = ShurikoModalButtonStyle.PRIMARY,
                    modifier = Modifier.testTag(confirmTestTag),
                )
            }
        },
    )
}
