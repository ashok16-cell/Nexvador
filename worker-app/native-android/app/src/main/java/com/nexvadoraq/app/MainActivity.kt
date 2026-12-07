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
                        Text("ENGLISH", color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                }
            },
            bottomBar = {
                NavigationBar {
                    listOf(
                        "home" to "Home",
                        "book" to "Book Work",
                        "jobs" to "Jobs",
                        "profile" to "Profile"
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
                        Text("Welcome", color = Navy, fontSize = 26.sp, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Text("Find work or book trusted workers with confidence.", color = Color.DarkGray)
                        Spacer(Modifier.height(18.dp))
                        FeatureCard("Book Workers", "Hourly, daily or monthly", onClick = { page = "book" })
                        FeatureCard("Find Jobs", "Opportunities matching your skills", onClick = { page = "jobs" })
                        FeatureCard("My Profile", "Account and personal information", onClick = { page = "profile" })
                    }
                    "book" -> NativePlaceholder(
                        "Book Workers",
                        "Your existing booking service will be connected during native app integration."
                    )
                    "jobs" -> NativePlaceholder(
                        "Jobs",
                        "Your existing jobs service will be connected during native app integration."
                    )
                    else -> NativePlaceholder(
                        "Profile",
                        "Firebase Login and user profiles will be connected in the next migration step."
                    )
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
