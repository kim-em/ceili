package net.tqft.ceili.ui

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val Orange = Color(0xFFFF883E)
private val Green = Color(0xFF169B62)
private val OrangeSoft = Color(0xFFFFD8B8)
private val GreenSoft = Color(0xFFC7E9D9)

object Tricolour {
    val orange = Orange
    val green = Green
    val white = Color.White
    val orangeSoft = OrangeSoft
    val greenSoft = GreenSoft
    val ink = Color(0xFF1A1A1A)
}

private val LightScheme = lightColorScheme(
    primary = Green,
    onPrimary = Color.White,
    secondary = Orange,
    onSecondary = Color.Black,
    background = Color.White,
    surface = Color.White,
    onBackground = Tricolour.ink,
    onSurface = Tricolour.ink,
)

@Composable
fun CeiliTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = LightScheme, content = content)
}
