package io.github.itisnotkeshav.zuri

import io.github.itisnotkeshav.zuri.automation.Scheduler
import io.github.itisnotkeshav.zuri.core.Automation
import io.github.itisnotkeshav.zuri.core.AutomationAction
import io.github.itisnotkeshav.zuri.core.DeviceGroup
import io.github.itisnotkeshav.zuri.core.DeviceRef
import io.github.itisnotkeshav.zuri.core.LightMode
import io.github.itisnotkeshav.zuri.core.LightProtocol
import io.github.itisnotkeshav.zuri.core.LightScope
import io.github.itisnotkeshav.zuri.core.AppSettings
import io.github.itisnotkeshav.zuri.core.Rgb
import io.github.itisnotkeshav.zuri.core.cast.CastKind
import io.github.itisnotkeshav.zuri.core.cast.CastMessage
import io.github.itisnotkeshav.zuri.core.cast.NS_RECEIVER
import io.github.itisnotkeshav.zuri.core.cast.appSession
import io.github.itisnotkeshav.zuri.core.cast.wavHeader
import io.github.itisnotkeshav.zuri.core.contrastRatio
import io.github.itisnotkeshav.zuri.core.fan.FanCommand
import io.github.itisnotkeshav.zuri.core.fan.FanLightMode
import io.github.itisnotkeshav.zuri.core.fan.FanPacket
import io.github.itisnotkeshav.zuri.core.fan.FanProtocol
import io.github.itisnotkeshav.zuri.core.fan.FanState
import io.github.itisnotkeshav.zuri.core.hsbToRgb
import io.github.itisnotkeshav.zuri.core.kelvinToRgb
import io.github.itisnotkeshav.zuri.core.providers.HueProvider
import io.github.itisnotkeshav.zuri.core.providers.LifxProvider
import io.github.itisnotkeshav.zuri.core.providers.Net
import io.github.itisnotkeshav.zuri.core.providers.WizProvider
import io.github.itisnotkeshav.zuri.core.providers.WledProvider
import io.github.itisnotkeshav.zuri.core.providers.YeelightProvider
import io.github.itisnotkeshav.zuri.core.readableOn
import io.github.itisnotkeshav.zuri.core.rgbToHsb
import io.github.itisnotkeshav.zuri.data.StoreJson
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.BufferedReader
import java.io.StringReader
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.util.Calendar
import java.util.TimeZone
import kotlin.concurrent.thread
import kotlin.math.abs

/** The Rust crates' unit tests, ported with the same test vectors. */
class ProtocolTest {
    private fun hex(s: String) = s.toByteArray().joinToString("") { "%02x".format(it) }

    // ---- color.rs
    @Test fun hexRoundTrip() {
        val c = Rgb(0x7C, 0x4D, 0xFF)
        assertEquals("#7C4DFF", c.toHex())
        assertEquals(c, Rgb.fromHex("#7c4dff"))
        assertEquals(c, Rgb.fromHex("FF7C4DFF"))
        assertNull(Rgb.fromHex("bad"))
    }

    @Test fun kelvinWarmIsAmberCoolIsWhite() {
        val candle = kelvinToRgb(2000)
        assertTrue(candle.r > candle.g && candle.g > candle.b)
        val day = kelvinToRgb(6500)
        assertTrue(day.r > 240 && day.g > 240 && day.b > 240)
    }

    @Test fun hsbRoundTrip() {
        for (s in listOf(Rgb(255, 0, 0), Rgb(0, 255, 0), Rgb(0, 0, 255), Rgb(124, 77, 255), Rgb(255, 179, 0))) {
            val h = rgbToHsb(s)
            val r = hsbToRgb(h.hue, h.saturation, h.brightness)
            assertTrue("$s -> $r", abs(s.r - r.r) <= 1 && abs(s.g - r.g) <= 1 && abs(s.b - r.b) <= 1)
        }
    }

    @Test fun readableOnWhiteBulb() {
        val chosen = readableOn(Rgb.WHITE, Rgb.WHITE, 4.5)
        assertEquals(Rgb(24, 24, 28), chosen)
        assertTrue(contrastRatio(Rgb.WHITE, chosen) >= 4.5)
    }

    // ---- providers
    /** Wi-Fi drops broadcasts, so a light that misses the first ask still has to be found. */
    @Test fun searchAsksAgainWhenAPacketIsLost() = runBlocking {
        DatagramSocket(0, InetAddress.getLoopbackAddress()).use { light ->
            light.soTimeout = 1500
            val responder = thread {
                val p = DatagramPacket(ByteArray(64), 64)
                light.receive(p) // lost
                light.receive(p)
                light.send(DatagramPacket("here".toByteArray(), 4, p.socketAddress))
            }
            val replies = Net.udpCollect(listOf(light.localAddress), light.localPort, "ask".toByteArray(), 1000)
            responder.join(2000)
            assertEquals(listOf("here"), replies.map { it.second.decodeToString() })
        }
    }

    @Test fun wizPilotColorAndScene() {
        val l = WizProvider.parsePilot(
            """{"method":"getPilot","result":{"mac":"a8bb50abcdef","rssi":-54,"state":true,"dimming":82,"r":124,"g":77,"b":255,"sceneId":0}}""",
            "192.168.1.40",
        )!!
        assertTrue(l.isOn)
        assertEquals(82, l.brightness)
        assertEquals(Rgb(124, 77, 255), l.color)
        assertEquals(LightMode.Color, l.currentMode)
        assertEquals(-54, l.rssi)
        val s = WizProvider.parsePilot("""{"result":{"mac":"a8bb50abcdef","state":true,"dimming":60,"sceneId":6,"speed":120}}""", "192.168.1.40")!!
        assertEquals(LightMode.Scene, s.currentMode)
        assertEquals(6, s.currentSceneId)
        assertEquals("Cozy", s.sceneName)
    }

    @Test fun yeelightSsdpAndGetProp() {
        val ssdp = "HTTP/1.1 200 OK\r\nLocation: yeelight://192.168.1.77:55443\r\nid: 0x0000000012ab\r\nmodel: color4\r\npower: on\r\nbright: 65\r\nct: 3500\r\nrgb: 16744448\r\nname: Reading\r\n"
        val l = YeelightProvider.parseSsdp(ssdp, "192.168.1.99")!!
        assertEquals("192.168.1.77", l.ipAddress)
        assertEquals("Reading", l.customName)
        assertEquals(65, l.brightness)
        assertEquals(Rgb(255, 128, 0), l.color)
        val q = YeelightProvider.parseGetProp("""{"id":1,"result":["on","40","4000","65535","Desk","color"]}""", "192.168.1.77")!!
        assertTrue(q.isOn)
        assertEquals(40, q.brightness)
        assertEquals(Rgb(0, 255, 255), q.color)
    }

    @Test fun lifxEncodeAndParse() {
        val power = LifxProvider.setPowerPacket(true, 300)
        assertEquals(42, power.size)
        assertEquals(42, (power[0].toInt() and 0xFF) or ((power[1].toInt() and 0xFF) shl 8))
        assertEquals(0x02, power[22].toInt() and 0xFF) // ack_required
        assertEquals(117, (power[32].toInt() and 0xFF) or ((power[33].toInt() and 0xFF) shl 8))
        val color = LifxProvider.setColorPacket(0, 0, 65535, 3500, 300)
        assertEquals(49, color.size)
        assertEquals(0x02, color[22].toInt() and 0xFF)

        val pkt = ByteArray(88)
        byteArrayOf(0xd0.toByte(), 0x73, 0xd5.toByte(), 0x01, 0x02, 0x03).copyInto(pkt, 8)
        fun le(at: Int, v: Int) { pkt[at] = v.toByte(); pkt[at + 1] = (v shr 8).toByte() }
        le(32, 107); le(36, 0); le(38, 65535); le(40, 32768); le(42, 3500); le(46, 65535)
        "Studio".toByteArray().copyInto(pkt, 48)
        val l = LifxProvider.parseState(pkt, "192.168.1.55")!!
        assertEquals("d0:73:d5:01:02:03", l.macAddress)
        assertEquals("Studio", l.customName)
        assertTrue(l.isOn)
        assertEquals(50, l.brightness)
        assertEquals(LightMode.Color, l.currentMode)
    }

    @Test fun wledInfoAndState() {
        val doc = Json.parseToJsonElement(
            """{"info":{"name":"Desk Strip","ver":"0.14.4","mac":"aabbccddeeff"},"state":{"on":true,"bri":128,"seg":[{"col":[[0,200,255]]}]}}""",
        ) as JsonObject
        val l = WledProvider.parse(doc, "192.168.1.90")!!
        assertEquals("Desk Strip", l.customName)
        assertEquals("0.14.4", l.firmwareVersion)
        assertEquals(50, l.brightness)
        assertEquals(Rgb(0, 200, 255), l.color)
    }

    @Test fun hueBridgeConfig() {
        val doc = Json.parseToJsonElement("""{"name":"Hue Bridge","modelid":"BSB002","mac":"00:17:88:aa:bb:cc","swversion":"1965053040"}""") as JsonObject
        val b = HueProvider.parseConfig(doc, "192.168.1.2")!!
        assertEquals(LightProtocol.PhilipsHue, b.protocol)
        assertEquals("Hue Bridge", b.customName)
        assertEquals("1965053040", b.firmwareVersion)
    }

    // ---- limelight-atomberg
    @Test fun fanStateBits() {
        val v = 0x10L or 0x20L or 4L or 0x08L or 0x8000L or (50L shl 8) or (2L shl 16) or (5L shl 24)
        val s = FanState.fromBits(v)
        assertTrue(s.power && s.led && !s.sleep)
        assertEquals(4, s.speed)
        assertEquals(50, s.brightness)
        assertEquals(2, s.timerHours)
        assertEquals(20, s.timerElapsedMins)
        assertEquals(FanLightMode.Daylight, s.lightMode)
    }

    @Test fun fanStateAndBeacons() {
        val state = hex("""{"device_id":"A1B2C3D4E5F6","message_id":"9","state_string":"147,0,0"}""")
        assertEquals(FanPacket.State("a1b2c3d4e5f6", FanState.fromBits(147)), FanProtocol.parse(state.toByteArray()))
        assertEquals(FanPacket.Beacon("a1b2c3d4e5f6", "R1"), FanProtocol.parse("a1b2c3d4e5f6_R1".toByteArray()))
        assertEquals(FanPacket.Beacon("a1b2c3d4e5f6", "I1"), FanProtocol.parse("a1b2c3d4e5f6I1".toByteArray()))
        assertEquals(FanPacket.Beacon("a1b2c3d4e5f6", ""), FanProtocol.parse("a1b2c3d4e5f6".toByteArray()))
        assertNull(FanProtocol.parse("hello".toByteArray()))
        assertNull(FanProtocol.parse("zzzzzzzzzzzz_R1".toByteArray()))
    }

    @Test fun fanCommands() {
        assertEquals("""{"speed":3}""", FanCommand.Speed(3).payload())
        assertEquals("""{"light_mode":"warm"}""", FanCommand.LightMode(FanLightMode.Warm).payload())
        assertNotNull(FanCommand.Speed(0).validate())
        assertNotNull(FanCommand.Speed(7).validate())
        assertNotNull(FanCommand.Timer(5).validate())
        assertNotNull(FanCommand.Brightness(5).validate())
        assertNull(FanCommand.Power(true).validate())
    }

    // ---- limelight-cast
    @Test fun castFrameRoundTrip() {
        val msg = CastMessage("sender-0", "receiver-0", NS_RECEIVER, """{"type":"GET_STATUS"}""")
        val wire = msg.encode()
        val len = ((wire[0].toInt() and 0xFF) shl 24) or ((wire[1].toInt() and 0xFF) shl 16) or ((wire[2].toInt() and 0xFF) shl 8) or (wire[3].toInt() and 0xFF)
        assertEquals(wire.size - 4, len)
        assertEquals(msg, CastMessage.decode(wire.copyOfRange(4, wire.size)))
        // A 200-byte payload needs a two-byte length varint.
        val big = msg.copy(payload = "x".repeat(200))
        assertEquals(big, CastMessage.decode(big.encode().let { it.copyOfRange(4, it.size) }))
        assertNull(CastMessage.decode(byteArrayOf(0x22, 0x7F)))
    }

    @Test fun findsDefaultReceiverSession() {
        val status = Json.parseToJsonElement(
            """{"status":{"applications":[{"appId":"233637DE","transportId":"x","sessionId":"y"},{"appId":"CC1AD845","transportId":"web-5","sessionId":"abc"}]}}""",
        ) as JsonObject
        assertEquals("web-5" to "abc", appSession(status))
        assertNull(appSession(Json.parseToJsonElement("""{"status":{}}""") as JsonObject))
    }

    @Test fun castKinds() {
        assertEquals(CastKind.Group, CastKind.classify("Google Cast Group", 4))
        assertEquals(CastKind.Tv, CastKind.classify("Chromecast", 5))
        assertEquals(CastKind.Speaker, CastKind.classify("Nest Audio", 4))
        assertEquals(CastKind.Speaker, CastKind.classify("Nest Mini", null))
    }

    @Test fun wavHeaderDescribes16BitPcm() {
        val h = wavHeader(48000, 2)
        assertEquals(44, h.size)
        assertEquals("RIFF", String(h, 0, 4))
        assertEquals("data", String(h, 36, 4))
        assertEquals(2, h[22].toInt())
        assertEquals(16, h[34].toInt())
    }

    // ---- automation.rs and group.rs
    private fun sample() = Automation(
        id = "a1", name = " Wake up ", enabled = true, minuteOfDay = 7 * 60 + 30, days = 0b001_1111,
        actions = listOf(AutomationAction.Lights(LightScope.All, true, 250, 1000)),
    )

    @Test fun dueOnlyOnItsDaysAndMinute() {
        val a = sample()
        assertTrue(a.isDue(0, 450))
        assertTrue(a.isDue(4, 450))
        assertFalse(a.isDue(5, 450))
        assertFalse(a.isDue(0, 451))
        assertFalse(a.copy(enabled = false).isDue(0, 450))
    }

    @Test fun sanitizingClampsAndRejects() {
        val a = sample().sanitized().getOrThrow()
        assertEquals("Wake up", a.name)
        assertEquals(AutomationAction.Lights(LightScope.All, true, 100, 2000), a.actions[0])
        assertTrue(sample().copy(days = 0).sanitized().isFailure)
        assertTrue(sample().copy(minuteOfDay = 1440).sanitized().isFailure)
        assertTrue(sample().copy(actions = emptyList()).sanitized().isFailure)
    }

    @Test fun jsonShapeMatchesTheDesktop() {
        val action = StoreJson.decodeFromString<AutomationAction>(
            """{"kind":"lights","scope":{"kind":"room","value":"Bedroom"},"power":false,"brightness":null,"kelvin":null}""",
        )
        assertEquals(AutomationAction.Lights(LightScope.Room("Bedroom"), false, null, null), action)
        assertEquals(AutomationAction.CastStart("abc"), StoreJson.decodeFromString<AutomationAction>("""{"kind":"castStart","deviceId":"abc"}"""))
        assertEquals(AutomationAction.Group("g1", true), StoreJson.decodeFromString<AutomationAction>("""{"kind":"group","groupId":"g1","power":true}"""))
        val g = StoreJson.decodeFromString<DeviceGroup>("""{"id":"g","name":"Night","members":[{"kind":"light","id":"a1b2"},{"kind":"fan","id":"f"}]}""")
        assertEquals(listOf(DeviceRef.Light("a1b2"), DeviceRef.Fan("f")), g.members)
    }

    @Test fun groupSanitizeDedupes() {
        val g = DeviceGroup("g", "  ", listOf(DeviceRef.Light("aa"), DeviceRef.Fan("f1"), DeviceRef.Light("aa"))).sanitized().getOrThrow()
        assertEquals("Group", g.name)
        assertEquals(listOf("aa"), g.lightKeys)
        assertEquals(listOf("f1"), g.fanIds)
        assertTrue(g.copy(members = emptyList()).sanitized().isFailure)
    }

    @Test fun deletingARoomUnassignsFansAndSpeakers() {
        val s = AppSettings(fanRooms = mapOf("f1" to "Office", "f2" to "Bedroom"), castRooms = mapOf("c1" to "office")).forgetRoom("Office")
        assertEquals(mapOf("f2" to "Bedroom"), s.fanRooms)
        assertTrue(s.castRooms.isEmpty())
    }

    @Test fun yeelightSkipsUnsolicitedPropsNotifications() {
        val stream = """
            {"method":"props","params":{"power":"on"}}
            {"id":7,"result":["ok"]}
        """.trimIndent()
        val line = YeelightProvider.readResponseLine(BufferedReader(StringReader(stream)), expectedId = 7)
        assertEquals("""{"id":7,"result":["ok"]}""", line)
    }

    @Test fun fanProtocolHandlesProxyPrefix() {
        val state = hex("""{"device_id":"A1B2C3D4E5F6","message_id":"1","state_string":"147,0,0"}""")
        val pkt = "PROXY TCP4 192.168.1.10 192.168.1.20 5000 5625\r\n$state"
        assertEquals(FanPacket.State("a1b2c3d4e5f6", FanState.fromBits(147)), FanProtocol.parse(pkt.toByteArray()))
    }

    @Test fun schedulerNextDueAndLateThreshold() {
        val cal = Calendar.getInstance(TimeZone.getDefault()).apply {
            set(2026, Calendar.DECEMBER, 14, 7, 29, 45) // Monday (day bit 0)
            set(Calendar.MILLISECOND, 0)
        }
        assertEquals(0, Scheduler.weekday(cal))
        val due = Scheduler.nextDue(listOf(sample()), cal.timeInMillis)!!
        val dueCal = Calendar.getInstance().apply { timeInMillis = due }
        assertEquals(7, dueCal.get(Calendar.HOUR_OF_DAY))
        assertEquals(30, dueCal.get(Calendar.MINUTE))
        assertFalse(Scheduler.isLate(due, due + 60_000L))
        assertTrue(Scheduler.isLate(due, due + 180_000L))
        assertNull(Scheduler.nextDue(listOf(sample().copy(enabled = false)), cal.timeInMillis))
    }
}
