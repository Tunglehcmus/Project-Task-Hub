package net.nta7.taskwidget.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import android.widget.Toast
import net.nta7.taskwidget.data.Prefs
import net.nta7.taskwidget.util.ColorOsBattery
import net.nta7.taskwidget.widget.WidgetPin

@Composable
fun SettingsScreen(vm: AppViewModel) {
    val context = LocalContext.current
    val configured by vm.configured.collectAsStateWithLifecycle()
    var base by remember { mutableStateOf(Prefs.apiBase(context)) }
    var token by remember { mutableStateOf(Prefs.token(context)) }

    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),
    ) {
        Text("Cài đặt", fontSize = 22.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onBackground)
        Spacer(Modifier.height(8.dp))

        SettingsCard("Kết nối máy chủ") {
            Text(
                if (configured) "● Đã kết nối" else "○ Chưa kết nối",
                color = if (configured) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.outline,
                fontSize = 13.sp,
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = base,
                onValueChange = { base = it },
                label = { Text("Địa chỉ máy chủ") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(8.dp))
            OutlinedTextField(
                value = token,
                onValueChange = { token = it },
                label = { Text("Token (Bearer)") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(10.dp))
            Button(
                onClick = { vm.saveSettings(base, token) },
                modifier = Modifier.fillMaxWidth(),
                enabled = base.isNotBlank() && token.isNotBlank(),
            ) { Text("Lưu & Kiểm tra") }
        }

        Spacer(Modifier.height(12.dp))
        SettingsCard("Đồng bộ") {
            Text("Làm mới dữ liệu và cập nhật widget trên màn hình chính.", fontSize = 13.sp, color = MaterialTheme.colorScheme.outline)
            Spacer(Modifier.height(8.dp))
            OutlinedButton(onClick = { vm.refreshAll() }, modifier = Modifier.fillMaxWidth()) {
                Text("Đồng bộ ngay")
            }
        }

        Spacer(Modifier.height(12.dp))
        SettingsCard("Chạy nền trên ColorOS / OPPO") {
            Text(
                "OPPO Find N5 (ColorOS) hay tắt ứng dụng nền, làm nhắc việc & cập nhật widget bị trễ. " +
                    "Bật 2 quyền dưới đây để widget và nhắc việc hoạt động ổn định.",
                fontSize = 13.sp,
                color = MaterialTheme.colorScheme.outline,
            )
            Spacer(Modifier.height(8.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { ColorOsBattery.openBatteryOptimization(context) }, modifier = Modifier.weight(1f)) {
                    Text("Tắt tối ưu pin", fontSize = 13.sp)
                }
                OutlinedButton(onClick = { ColorOsBattery.openAutoStart(context) }, modifier = Modifier.weight(1f)) {
                    Text("Tự khởi động", fontSize = 13.sp)
                }
            }
        }

        Spacer(Modifier.height(12.dp))
        SettingsCard("Thêm widget ra màn hình chính") {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(
                    onClick = {
                        if (!WidgetPin.requestOverview(context)) {
                            Toast.makeText(context, "Launcher không hỗ trợ — kéo tay từ menu Widget", Toast.LENGTH_LONG).show()
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) { Text("+ Tổng quan", fontSize = 13.sp) }
                OutlinedButton(
                    onClick = {
                        if (!WidgetPin.requestAgenda(context)) {
                            Toast.makeText(context, "Launcher không hỗ trợ — kéo tay từ menu Widget", Toast.LENGTH_LONG).show()
                        }
                    },
                    modifier = Modifier.weight(1f),
                ) { Text("+ Lịch việc", fontSize = 13.sp) }
            }
            Spacer(Modifier.height(8.dp))
            Text(
                "Hoặc: giữ tay màn hình chính → Widget → \"NTA Task\".",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.outline,
            )
        }
        Spacer(Modifier.height(24.dp))
        Text("NTA Task v1.0 · net.nta7.taskwidget", fontSize = 11.sp, color = MaterialTheme.colorScheme.outline)
    }
}

@Composable
private fun SettingsCard(title: String, content: @Composable () -> Unit) {
    Card(
        Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
    ) {
        Column(Modifier.padding(16.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, color = MaterialTheme.colorScheme.onSurface)
            Spacer(Modifier.height(8.dp))
            content()
        }
    }
}
