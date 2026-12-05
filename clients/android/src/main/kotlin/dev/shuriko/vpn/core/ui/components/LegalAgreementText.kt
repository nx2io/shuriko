package dev.shuriko.vpn.core.ui.components

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import dev.shuriko.vpn.R
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

/**
 * Shared clickable Terms of Use & Privacy Policy agreement text used by both
 * [ShurikoVpnDisclosureModal] and the Auth screen.
 */
@Composable
fun LegalAgreementText(
    legalBaseUrl: String,
    legalPrefix: String,
    modifier: Modifier = Modifier,
    leadingSummary: String? = null,
    style: TextStyle = MaterialTheme.typography.bodySmall,
    color: Color = ShurikoTheme.colors.textSecondary,
    textAlign: TextAlign? = null,
) {
    val colors = ShurikoTheme.colors
    val uriHandler = LocalUriHandler.current
    val cleanBaseUrl = legalBaseUrl.trimEnd('/')
    val termsUrl = "$cleanBaseUrl/terms"
    val privacyUrl = "$cleanBaseUrl/privacy"

    val termsLabel = stringResource(R.string.legal_terms_of_use)
    val legalConjunction = stringResource(R.string.vpn_disclosure_legal_conjunction)
    val privacyLabel = stringResource(R.string.legal_privacy_policy)
    val legalSuffix = stringResource(R.string.vpn_disclosure_legal_suffix)

    val primaryLinkColor = if (colors.isDark) colors.crimsonBright else colors.crimson
    val linkStyles = remember(primaryLinkColor) {
        TextLinkStyles(
            style = SpanStyle(
                color = primaryLinkColor,
                fontWeight = FontWeight.SemiBold,
                textDecoration = TextDecoration.Underline,
            ),
        )
    }

    val annotatedAgreement = remember(
        leadingSummary,
        legalPrefix,
        termsLabel,
        legalConjunction,
        privacyLabel,
        legalSuffix,
        termsUrl,
        privacyUrl,
        linkStyles,
    ) {
        buildAnnotatedString {
            if (!leadingSummary.isNullOrBlank()) {
                append(leadingSummary.trim())
                append("\n\n")
            }
            append(legalPrefix.trim())
            append(" ")
            withLink(
                LinkAnnotation.Url(
                    url = termsUrl,
                    styles = linkStyles,
                ) {
                    runCatching { uriHandler.openUri(termsUrl) }
                },
            ) {
                append(termsLabel.trim())
            }
            append(" ")
            append(legalConjunction.trim())
            append(" ")
            withLink(
                LinkAnnotation.Url(
                    url = privacyUrl,
                    styles = linkStyles,
                ) {
                    runCatching { uriHandler.openUri(privacyUrl) }
                },
            ) {
                append(privacyLabel.trim())
            }
            append(legalSuffix.trim())
        }
    }

    Text(
        text = annotatedAgreement,
        style = style,
        color = color,
        textAlign = textAlign,
        modifier = modifier,
    )
}
