package dev.shuriko.vpn.desktop.core.ui.craft

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private const val SHURIKO_LOGO_VIEWPORT = 1476f
private const val SHURIKO_LOGO_OFFSET_X = -227f
private const val SHURIKO_LOGO_OFFSET_Y = -220f

/**
 * Canonical 4-point Shuriko shuriken path matching Android's `ic_symbol_*.xml`.
 */
private const val SHURIKO_LOGO_PATH_DATA =
    "M777.0 700.0C880.0 585.0 930.0 430.0 965.0 220.0C1000.0 430.0 1050.0 585.0 1157.0 700.0" +
        "L1157.6 700.6C1136.6 706.4 1114.0 721.1 1095.5 743.1C1060.7 784.6 1053.8 836.1 1080.0 858.1" +
        "C1106.2 880.1 1155.7 864.3 1190.5 822.9C1206.5 803.8 1216.6 782.7 1220.3 763.3" +
        "L1222.0 765.0L1219.8 766.7L1223.0 770.0C1338.0 873.0 1493.0 923.0 1703.0 958.0" +
        "C1493.0 993.0 1338.0 1043.0 1223.0 1150.0L1222.4 1150.6C1216.6 1129.6 1201.9 1107.0 1179.9 1088.5" +
        "C1138.4 1053.7 1086.9 1046.8 1064.9 1073.0C1042.9 1099.2 1058.7 1148.7 1100.1 1183.5" +
        "C1119.2 1199.5 1140.3 1209.6 1159.7 1213.3L1158.0 1215.0L1156.3 1212.8L1153.0 1216.0" +
        "C1050.0 1331.0 1000.0 1486.0 965.0 1696.0C930.0 1486.0 880.0 1331.0 773.0 1216.0" +
        "L772.4 1215.4C793.4 1209.6 816.0 1194.9 834.5 1172.9C869.3 1131.4 876.2 1079.9 850.0 1057.9" +
        "C823.8 1035.9 774.3 1051.7 739.5 1093.1C723.5 1112.2 713.4 1133.3 709.7 1152.7" +
        "L708.0 1151.0L710.2 1149.3L707.0 1146.0C592.0 1043.0 437.0 993.0 227.0 958.0" +
        "C437.0 923.0 592.0 873.0 707.0 766.0L707.6 765.4C713.4 786.4 728.1 809.0 750.1 827.5" +
        "C791.6 862.3 843.1 869.2 865.1 843.0C887.1 816.8 871.3 767.3 829.9 732.5" +
        "C810.8 716.5 789.7 706.4 770.3 702.7L772.0 701.0L773.7 703.2Z" +
        "M1068.0 958.0C1068.0 901.1 1021.9 855.0 965.0 855.0C908.1 855.0 862.0 901.1 862.0 958.0" +
        "C862.0 1014.9 908.1 1061.0 965.0 1061.0C1021.9 1061.0 1068.0 1014.9 1068.0 958.0Z"

private val ShurikoLogoPath: Path by lazy {
    PathParser().parsePathString(SHURIKO_LOGO_PATH_DATA).toPath().apply {
        fillType = PathFillType.EvenOdd
    }
}

/**
 * Draws the crisp vector Shuriko shuriken emblem aspect-fitted and centered within [boundsSize]
 * starting at [topLeft], with optional [alpha].
 */
fun DrawScope.drawShurikoLogo(
    color: Color,
    topLeft: Offset = Offset.Zero,
    boundsSize: Size = this.size,
    alpha: Float = 1f,
) {
    val minDim = minOf(boundsSize.width, boundsSize.height)
    if (minDim <= 0f || alpha <= 0.005f) return
    val scale = minDim / SHURIKO_LOGO_VIEWPORT
    val dx = topLeft.x + (boundsSize.width - SHURIKO_LOGO_VIEWPORT * scale) * 0.5f
    val dy = topLeft.y + (boundsSize.height - SHURIKO_LOGO_VIEWPORT * scale) * 0.5f

    withTransform({
        translate(left = dx, top = dy)
        scale(scaleX = scale, scaleY = scale, pivot = Offset.Zero)
        translate(left = SHURIKO_LOGO_OFFSET_X, top = SHURIKO_LOGO_OFFSET_Y)
    }) {
        drawPath(
            path = ShurikoLogoPath,
            color = color,
            alpha = alpha,
        )
    }
}

/**
 * Reusable crisp vector Shuriko shuriken emblem composable for top bars and the Connect Dial.
 */
@Composable
fun DesktopShurikoLogo(
    tint: Color,
    modifier: Modifier = Modifier,
    size: Dp = 22.dp,
    alpha: Float = 1f,
    contentDescription: String? = null,
) {
    val semanticsModifier = if (contentDescription != null) {
        Modifier.semantics { this.contentDescription = contentDescription }
    } else {
        Modifier
    }
    Canvas(
        modifier = modifier
            .size(size)
            .then(semanticsModifier),
    ) {
        drawShurikoLogo(color = tint, alpha = alpha)
    }
}
