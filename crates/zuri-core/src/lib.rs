//! Pure domain models, color math, smart-lighting protocol drivers,
//! persistent storage, and async command/event engine for Zuri.

pub mod automation;
pub mod color;
pub mod engine;
pub mod icons;
pub mod model;
pub mod providers;
pub mod scenes;
pub mod service;
pub mod settings;
pub mod storage;

pub use automation::{Automation, AutomationAction, LightScope};
pub use color::{ColorSwatch, KELVIN_PRESETS, PRESET_SWATCHES, Rgb};
pub use engine::{Command, DeviceTarget, Event, LightEngine, Waker};
pub use icons::{LightIconKind, LightIconMeta};
pub use model::{LightMode, LightProtocol, LightState, SavedDeviceRecord, SmartLight};
pub use providers::LightProvider;
pub use providers::hue::HuePairResult;
pub use providers::matter::MatterDiscoveredDevice;
pub use scenes::{ALL_SCENES, SceneCategory, WizScene};
pub use service::UniversalLightService;
pub use settings::{AppSettings, DeviceMeta, StudioBackground, Theme, ThemeMode};
pub use storage::{Storage, StorageError};
