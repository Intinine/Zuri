package io.github.itisnotkeshav.zuri.data

import android.util.AtomicFile
import io.github.itisnotkeshav.zuri.core.AppSettings
import io.github.itisnotkeshav.zuri.core.SavedDevice
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.io.File

/** Same JSON shapes as the desktop: sealed types carry a `kind` field. */
val StoreJson = Json {
    classDiscriminator = "kind"
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = true
    coerceInputValues = true
}

/**
 * Settings and saved lights, as JSON in the app's private files. Writes are atomic (AtomicFile),
 * so a crash mid-write keeps the last good copy. Ported from limelight-core `storage.rs`.
 */
class Storage(dir: File) {
    private val settingsFile = AtomicFile(File(dir, "settings.json"))
    private val devicesFile = AtomicFile(File(dir, "devices.json"))

    fun loadSettings(): AppSettings = read(settingsFile)?.let {
        runCatching { StoreJson.decodeFromString(AppSettings.serializer(), it) }.getOrNull()
    } ?: AppSettings()

    fun loadDevices(): List<SavedDevice> = read(devicesFile)?.let {
        runCatching { StoreJson.decodeFromString(ListSerializer(SavedDevice.serializer()), it) }.getOrNull()
    } ?: emptyList()

    suspend fun saveSettings(s: AppSettings) = write(settingsFile, StoreJson.encodeToString(AppSettings.serializer(), s))

    suspend fun saveDevices(d: List<SavedDevice>) = write(devicesFile, StoreJson.encodeToString(ListSerializer(SavedDevice.serializer()), d))

    private fun read(f: AtomicFile): String? = runCatching { f.readFully().decodeToString() }.getOrNull()

    private suspend fun write(f: AtomicFile, text: String) = withContext(Dispatchers.IO) {
        synchronized(f) {
            val out = f.startWrite()
            try {
                out.write(text.toByteArray())
                f.finishWrite(out)
            } catch (e: Exception) {
                f.failWrite(out)
            }
        }
    }
}
