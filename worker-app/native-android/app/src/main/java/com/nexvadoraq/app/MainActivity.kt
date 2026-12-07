package com.nexvadoraq.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Navy = Color(0xFF092B3A)
private val Teal = Color(0xFF087D79)
private val Pale = Color(0xFFF1F6F8)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { HireHubNativeApp() }
    }
}

@Composable
fun HireHubNativeApp() {
    var page by remember { mutableStateOf("home") }
    var kannada by remember { mutableStateOf(true) }
    MaterialTheme(
        colorScheme = lightColorScheme(primary = Teal, secondary = Navy, background = Pale)
    ) {
        Scaffold(
            topBar = {
                Surface(color = Navy) {
                    Row(
                        Modifier.fillMaxWidth().padding(18.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column {
                            Text("NEXVADORAQ", color = Color.White, fontWeight = FontWeight.Black, letterSpacing = 2.sp)
                            Text("HIREHUB", color = Color(0xFFB6D2D8), fontSize = 11.sp)
                        }
                        TextButton(onClick = { kannada = !kannada }) {
                            Text(if (kannada) "ಕನ್ನಡ" else "English", color = Color.White)
                        }
                    }
                }
            },
            bottomBar = {
                NavigationBar {
                    listOf(
                        "home" to if (kannada) "ಮುಖಪುಟ" else "Home",
                        "book" to if (kannada) "ಕೆಲಸ ಬುಕ್" else "Book Work",
                        "jobs" to if (kannada) "ಉದ್ಯೋಗಗಳು" else "Jobs",
                        "profile" to if (kannada) "ಪ್ರೊಫೈಲ್" else "Profile"
                    ).forEach { (key, label) ->
                        NavigationBarItem(
                            selected = page == key,
                            onClick = { page = key },
                            icon = { Text(when (key) { "home" -> "⌂"; "book" -> "＋"; "jobs" -> "▤"; else -> "●" }) },
                            label = { Text(label) }
                        )
                    }
                }
            },
            containerColor = Pale
        ) { padding ->
            Column(
                Modifier.fillMaxSize().padding(padding).verticalScroll(rememberScrollState()).padding(18.dp)
            ) {
                when (page) {
                    "home" -> {
                        Text(if (kannada) "ಸ್ವಾಗತ" else "Welcome", color = Navy, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text(
                            if (kannada) "ಕೆಲಸ ಹುಡುಕಿ ಅಥವಾ ನಂಬಿಕೆಯಿಂದ ಕೆಲಸಗಾರರನ್ನು ಬುಕ್ ಮಾಡಿ."
                            else "Find work or book trusted workers with confidence.",
                            color = Color.DarkGray
                        )
                        Spacer(Modifier.height(18.dp))
                        FeatureCard(if (kannada) "ಕೆಲಸಗಾರರನ್ನು ಬುಕ್ ಮಾಡಿ" else "Book Workers",
                            if (kannada) "ಗಂಟೆ, ದಿನ ಅಥವಾ ತಿಂಗಳ ಆಧಾರದ ಮೇಲೆ" else "Hourly, daily or monthly",
                            onClick = { page = "book" })
                        FeatureCard(if (kannada) "ಉದ್ಯೋಗ ಹುಡುಕಿ" else "Find Jobs",
                            if (kannada) "ನಿಮ್ಮ ಕೌಶಲ್ಯಕ್ಕೆ ಹೊಂದುವ ಕೆಲಸಗಳು" else "Opportunities matching your skills",
                            onClick = { page = "jobs" })
                        FeatureCard(if (kannada) "ನನ್ನ ಪ್ರೊಫೈಲ್" else "My Profile",
                            if (kannada) "ಖಾತೆ ಮತ್ತು ವೈಯಕ್ತಿಕ ಮಾಹಿತಿ" else "Account and personal information",
                            onClick = { page = "profile" })
                    }
                    "book" -> NativePlaceholder(if (kannada) "ಕೆಲಸಗಾರರನ್ನು ಬುಕ್ ಮಾಡಿ" else "Book Workers",
                        if (kannada) "ಮುಂದಿನ ಹಂತದಲ್ಲಿ Firebase booking ಸೇವೆ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತದೆ." else "Firebase booking services will be connected in the next migration step.")
                    "jobs" -> NativePlaceholder(if (kannada) "ಉದ್ಯೋಗಗಳು" else "Jobs",
                        if (kannada) "ಮುಂದಿನ ಹಂತದಲ್ಲಿ ನೈಜ ಉದ್ಯೋಗ ಪಟ್ಟಿ ಮತ್ತು ಅರ್ಜಿ ವ್ಯವಸ್ಥೆ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತದೆ." else "Live job listings and applications will be connected in the next migration step.")
                    else -> NativePlaceholder(if (kannada) "ಪ್ರೊಫೈಲ್" else "Profile",
                        if (kannada) "ಮುಂದಿನ ಹಂತದಲ್ಲಿ Firebase Login ಮತ್ತು ಬಳಕೆದಾರ ಪ್ರೊಫೈಲ್ ಸಂಪರ್ಕಿಸಲಾಗುತ್ತದೆ." else "Firebase Login and user profiles will be connected in the next migration step.")
                }
            }
        }
    }
}

@Composable
private fun FeatureCard(title: String, description: String, onClick: () -> Unit) {
    Card(onClick = onClick, modifier = Modifier.fillMaxWidth().padding(vertical = 7.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White)) {
        Column(Modifier.padding(18.dp)) {
            Text(title, color = Navy, fontWeight = FontWeight.Bold, fontSize = 18.sp)
            Spacer(Modifier.height(5.dp))
            Text(description, color = Color.Gray)
        }
    }
}

@Composable
private fun NativePlaceholder(title: String, description: String) {
    Column(Modifier.fillMaxWidth().padding(top = 20.dp)) {
        Text(title, color = Navy, fontSize = 24.sp, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(12.dp))
        Card(colors = CardDefaults.cardColors(containerColor = Color.White)) {
            Text(description, Modifier.padding(18.dp), color = Color.DarkGray)
        }
    }
}
