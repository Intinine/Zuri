use crate::color::Rgb;
use crate::model::{LightProtocol, SmartLight};
use crate::providers::LightProvider;
use crate::providers::govee::GoveeProvider;
use crate::providers::hue::{HuePairResult, HueProvider};
use crate::providers::kasa::KasaProvider;
use crate::providers::lifx::LifxProvider;
use crate::providers::matter::MatterProvider;
use crate::providers::shelly::ShellyProvider;
use crate::providers::tasmota::TasmotaProvider;
use crate::providers::wiz::WizProvider;
use crate::providers::wled::WledProvider;
use crate::providers::yeelight::YeelightProvider;
use std::collections::{BTreeMap, HashMap};
use std::sync::Arc;
use std::time::Duration;
use tokio::task::JoinSet;

/// Aggregates all local smart lighting protocol providers behind a uniform API.
#[derive(Clone)]
pub struct UniversalLightService {
    providers: HashMap<LightProtocol, Arc<dyn LightProvider>>,
    hue: Option<Arc<HueProvider>>,
    matter: Option<Arc<MatterProvider>>,
}

impl Default for UniversalLightService {
    fn default() -> Self {
        Self::new()
    }
}

impl UniversalLightService {
    pub fn new() -> Self {
        let mut providers: HashMap<LightProtocol, Arc<dyn LightProvider>> = HashMap::new();
        let hue = Arc::new(HueProvider::default());
        let matter = Arc::new(MatterProvider::default());
        providers.insert(LightProtocol::WiZ, Arc::new(WizProvider));
        providers.insert(
            LightProtocol::Yeelight,
            Arc::new(YeelightProvider::default()),
        );
        providers.insert(LightProtocol::WLED, Arc::new(WledProvider::default()));
        providers.insert(LightProtocol::LIFX, Arc::new(LifxProvider));
        providers.insert(LightProtocol::PhilipsHue, hue.clone());
        providers.insert(LightProtocol::Govee, Arc::new(GoveeProvider));
        providers.insert(LightProtocol::Shelly, Arc::new(ShellyProvider::default()));
        providers.insert(LightProtocol::Tasmota, Arc::new(TasmotaProvider::default()));
        providers.insert(LightProtocol::Kasa, Arc::new(KasaProvider));
        providers.insert(LightProtocol::Matter, matter.clone());
        Self {
            providers,
            hue: Some(hue),
            matter: Some(matter),
        }
    }

    /// Constructs a service with custom/mock providers (primarily for unit tests).
    pub fn with_providers(providers: HashMap<LightProtocol, Arc<dyn LightProvider>>) -> Self {
        Self {
            providers,
            hue: None,
            matter: None,
        }
    }

    pub fn set_matter_dir(&self, dir: std::path::PathBuf) {
        if let Some(matter) = &self.matter {
            matter.set_data_dir(dir);
        }
    }

    pub async fn pair_matter_device(
        &self,
        setup_code: &str,
        label: Option<String>,
    ) -> Result<SmartLight, String> {
        let matter = self
            .matter
            .as_ref()
            .ok_or_else(|| "Matter provider is unavailable.".to_owned())?;
        matter.pair_device(setup_code, label).await
    }

    pub fn set_hue_keys(&self, keys: &BTreeMap<String, String>) {
        if let Some(hue) = &self.hue {
            hue.set_keys(keys);
        }
    }

    pub async fn pair_hue_bridge(&self, ip: &str) -> Result<HuePairResult, String> {
        let hue = self
            .hue
            .as_ref()
            .ok_or_else(|| "Philips Hue provider is unavailable.".to_owned())?;
        hue.pair_bridge(ip).await
    }

    pub fn provider(&self, protocol: LightProtocol) -> Option<&Arc<dyn LightProvider>> {
        self.providers.get(&protocol)
    }

    /// Discovers devices across all registered protocols concurrently and deduplicates by IP.
    pub async fn discover_all(&self, timeout: Duration) -> Vec<SmartLight> {
        self.discover_protocols(LightProtocol::ALL, timeout).await
    }

    /// Discovers devices for the given subset of protocols concurrently and deduplicates by IP.
    pub async fn discover_protocols(
        &self,
        protocols: &[LightProtocol],
        timeout: Duration,
    ) -> Vec<SmartLight> {
        let mut set = JoinSet::new();
        for proto in protocols {
            if let Some(provider) = self.providers.get(proto) {
                let provider = provider.clone();
                set.spawn(async move { provider.discover(timeout).await });
            }
        }

        let mut by_ip: HashMap<String, SmartLight> = HashMap::new();
        while let Some(joined) = set.join_next().await {
            if let Ok(lights) = joined {
                for light in lights {
                    by_ip
                        .entry(light.ip_address.to_ascii_lowercase())
                        .or_insert(light);
                }
            }
        }
        let mut result: Vec<SmartLight> = by_ip.into_values().collect();
        result.sort_by(|a, b| a.ip_address.cmp(&b.ip_address));
        result
    }

    /// Probes an IP address using `preferred` first, optionally falling back through all protocols.
    pub async fn probe_device(
        &self,
        ip: &str,
        preferred: Option<LightProtocol>,
        fallback_to_all: bool,
    ) -> Option<SmartLight> {
        if let Some(pref) = preferred {
            if let Some(provider) = self.providers.get(&pref)
                && let Some(light) = provider.query_device(ip).await
            {
                return Some(light);
            }
            if !fallback_to_all {
                return None;
            }
        }

        for &proto in LightProtocol::ALL {
            if preferred == Some(proto) {
                continue;
            }
            if let Some(provider) = self.providers.get(&proto)
                && let Some(light) = provider.query_device(ip).await
            {
                return Some(light);
            }
        }
        None
    }

    pub async fn set_state(&self, protocol: LightProtocol, ip: &str, is_on: bool) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_state(ip, is_on).await,
            None => false,
        }
    }

    pub async fn set_brightness(&self, protocol: LightProtocol, ip: &str, brightness: u8) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_brightness(ip, brightness).await,
            None => false,
        }
    }

    pub async fn set_color_temperature(
        &self,
        protocol: LightProtocol,
        ip: &str,
        kelvin: u16,
    ) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_color_temperature(ip, kelvin).await,
            None => false,
        }
    }

    pub async fn set_rgb_color(&self, protocol: LightProtocol, ip: &str, rgb: Rgb) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_rgb_color(ip, rgb).await,
            None => false,
        }
    }

    pub async fn set_scene(
        &self,
        protocol: LightProtocol,
        ip: &str,
        scene_id: u16,
        speed: Option<u8>,
    ) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_scene(ip, scene_id, speed).await,
            None => false,
        }
    }

    pub async fn set_speed(&self, protocol: LightProtocol, ip: &str, speed: u8) -> bool {
        match self.provider(protocol) {
            Some(p) => p.set_speed(ip, speed).await,
            None => false,
        }
    }

    pub async fn pulse_light(&self, protocol: LightProtocol, ip: &str) -> bool {
        match self.provider(protocol) {
            Some(p) => p.pulse_light(ip).await,
            None => false,
        }
    }

    pub async fn reboot_light(&self, protocol: LightProtocol, ip: &str) -> bool {
        match self.provider(protocol) {
            Some(p) => p.reboot_light(ip).await,
            None => false,
        }
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::providers::BoxFuture;
    use std::sync::Mutex;

    #[derive(Default)]
    pub struct MockProvider {
        pub proto: LightProtocol,
        pub lights: Vec<SmartLight>,
        pub calls: Mutex<Vec<String>>,
        pub fail_state: bool,
    }

    impl LightProvider for MockProvider {
        fn protocol(&self) -> LightProtocol {
            self.proto
        }

        fn protocol_name(&self) -> &'static str {
            self.proto.full_name()
        }

        fn discover(&self, _timeout: Duration) -> BoxFuture<'_, Vec<SmartLight>> {
            let out = self.lights.clone();
            Box::pin(async move { out })
        }

        fn query_device<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, Option<SmartLight>> {
            let found = self.lights.iter().find(|l| l.ip_address == ip).cloned();
            Box::pin(async move { found })
        }

        fn set_state<'a>(&'a self, ip: &'a str, is_on: bool) -> BoxFuture<'a, bool> {
            self.calls
                .lock()
                .unwrap()
                .push(format!("state:{ip}:{is_on}"));
            let ok = !self.fail_state;
            Box::pin(async move { ok })
        }

        fn set_brightness<'a>(&'a self, ip: &'a str, b: u8) -> BoxFuture<'a, bool> {
            self.calls.lock().unwrap().push(format!("bri:{ip}:{b}"));
            Box::pin(async { true })
        }

        fn set_color_temperature<'a>(&'a self, ip: &'a str, k: u16) -> BoxFuture<'a, bool> {
            self.calls.lock().unwrap().push(format!("ct:{ip}:{k}"));
            Box::pin(async { true })
        }

        fn set_rgb_color<'a>(&'a self, ip: &'a str, rgb: Rgb) -> BoxFuture<'a, bool> {
            self.calls
                .lock()
                .unwrap()
                .push(format!("rgb:{ip}:{}", rgb.to_hex()));
            Box::pin(async { true })
        }

        fn set_scene<'a>(&'a self, ip: &'a str, id: u16, sp: Option<u8>) -> BoxFuture<'a, bool> {
            self.calls
                .lock()
                .unwrap()
                .push(format!("scene:{ip}:{id}:{sp:?}"));
            Box::pin(async { true })
        }

        fn set_speed<'a>(&'a self, ip: &'a str, sp: u8) -> BoxFuture<'a, bool> {
            self.calls.lock().unwrap().push(format!("speed:{ip}:{sp}"));
            Box::pin(async { true })
        }

        fn pulse_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
            self.calls.lock().unwrap().push(format!("pulse:{ip}"));
            Box::pin(async { true })
        }

        fn reboot_light<'a>(&'a self, ip: &'a str) -> BoxFuture<'a, bool> {
            self.calls.lock().unwrap().push(format!("reboot:{ip}"));
            Box::pin(async { true })
        }
    }

    #[tokio::test]
    async fn discover_deduplicates_ips_and_probe_respects_priority() {
        let wiz = Arc::new(MockProvider {
            proto: LightProtocol::WiZ,
            lights: vec![SmartLight {
                protocol: LightProtocol::WiZ,
                ip_address: "192.168.1.10".to_owned(),
                ..Default::default()
            }],
            ..Default::default()
        });
        let wled = Arc::new(MockProvider {
            proto: LightProtocol::WLED,
            lights: vec![
                SmartLight {
                    protocol: LightProtocol::WLED,
                    ip_address: "192.168.1.10".to_owned(),
                    ..Default::default()
                },
                SmartLight {
                    protocol: LightProtocol::WLED,
                    ip_address: "192.168.1.20".to_owned(),
                    ..Default::default()
                },
            ],
            ..Default::default()
        });

        let mut map: HashMap<LightProtocol, Arc<dyn LightProvider>> = HashMap::new();
        map.insert(LightProtocol::WiZ, wiz);
        map.insert(LightProtocol::WLED, wled);
        let service = UniversalLightService::with_providers(map);

        let all = service.discover_all(Duration::from_millis(50)).await;
        assert_eq!(all.len(), 2);

        let probed = service
            .probe_device("192.168.1.20", Some(LightProtocol::WiZ), false)
            .await;
        assert!(probed.is_none());

        let fallback = service
            .probe_device("192.168.1.20", Some(LightProtocol::WiZ), true)
            .await;
        assert_eq!(fallback.unwrap().protocol, LightProtocol::WLED);
    }
}
