package app.geochat.nativeapp.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val GeoEmerald = Color(0xFF146B52)
val GeoEmeraldDark = Color(0xFF259D78)
val GeoBubbleSelf = Color(0xFF164E3F)
val GeoBlueTick = Color(0xFF38BDF8)

private val LightScheme = lightColorScheme(
    primary = GeoEmerald,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD8EFE6),
    onPrimaryContainer = Color(0xFF0A3A2C),
    background = Color(0xFFF6F5F1),
    onBackground = Color(0xFF161614),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF161614),
    surfaceVariant = Color(0xFFECEAE3),
    onSurfaceVariant = Color(0xFF5B5953),
    outline = Color(0xFFE0DDD4),
    error = Color(0xFFC83E3B)
)

private val DarkScheme = darkColorScheme(
    primary = GeoEmeraldDark,
    onPrimary = Color.White,
    primaryContainer = Color(0xFF143C30),
    onPrimaryContainer = Color(0xFF9EE3CA),
    background = Color(0xFF0D0F12),
    onBackground = Color(0xFFF2F1EC),
    surface = Color(0xFF161A20),
    onSurface = Color(0xFFF2F1EC),
    surfaceVariant = Color(0xFF1C2128),
    onSurfaceVariant = Color(0xFF9CA3AE),
    outline = Color(0xFF252B34),
    error = Color(0xFFE0524F)
)

@Composable
fun GeoChatTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkScheme else LightScheme,
        content = content
    )
}
