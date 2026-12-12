//! The window backdrop, drawn with wgpu on Metal.
//!
//! This is the only thing Limelight paints itself on macOS: a full-window
//! tint (theme base mixed with the accent, as on Windows), with a faint
//! top-to-bottom sheen and a fine grain so the translucent surface reads as
//! frosted acrylic rather than flat colour. AppKit's behind-window material
//! sits beneath it and the transparent WKWebView above it. The instance is
//! created with `Backends::METAL` only and the crate is compiled without the
//! GL backend, so no OpenGL context is ever made.
//!
//! The renderer draws on demand: when the settings change, the window
//! resizes or its scale changes. Nothing animates, so no frame loop runs.

use raw_window_handle::{RawDisplayHandle, RawWindowHandle};

/// What the backdrop shows.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct BackdropParams {
    /// The surface colour in sRGB, 0 to 1.
    pub tint: [f32; 3],
    /// Opacity of the tint over the material: 1 is solid.
    pub alpha: f32,
    /// Dark themes get a slightly stronger sheen and grain.
    pub dark: bool,
}

impl Default for BackdropParams {
    fn default() -> Self {
        Self {
            tint: [12.0 / 255.0, 13.0 / 255.0, 18.0 / 255.0],
            alpha: 1.0,
            dark: true,
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
struct Uniforms {
    /// rgb tint and alpha.
    tint: [f32; 4],
    /// width, height (pixels), sheen strength, grain strength.
    shape: [f32; 4],
    /// x: 1 when the surface wants premultiplied output.
    flags: [f32; 4],
}

const SHADER: &str = crate::BACKDROP_WGSL;

/// A wgpu device, surface and pipeline bound to one NSView.
pub struct BackdropRenderer {
    // Field order is drop order: the surface goes before the device and
    // instance that made it.
    surface: wgpu::Surface<'static>,
    config: wgpu::SurfaceConfiguration,
    pipeline: wgpu::RenderPipeline,
    uniforms: wgpu::Buffer,
    bind_group: wgpu::BindGroup,
    premultiplied: bool,
    params: BackdropParams,
    queue: wgpu::Queue,
    device: wgpu::Device,
    _adapter: wgpu::Adapter,
    _instance: wgpu::Instance,
}

impl BackdropRenderer {
    /// Makes a Metal-only device and a surface on the view behind
    /// `window_handle`, `width` by `height` physical pixels.
    ///
    /// # Safety
    ///
    /// The handles must name a live view that outlives the renderer, and this
    /// must run on the main thread.
    pub unsafe fn new(
        display_handle: RawDisplayHandle,
        window_handle: RawWindowHandle,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::METAL,
            ..wgpu::InstanceDescriptor::new_without_display_handle()
        });
        // SAFETY: the caller guarantees the view outlives the surface.
        let surface = unsafe {
            instance.create_surface_unsafe(wgpu::SurfaceTargetUnsafe::RawHandle {
                raw_display_handle: Some(display_handle),
                raw_window_handle: window_handle,
            })
        }
        .map_err(|err| format!("backdrop surface: {err}"))?;

        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            // The integrated GPU is plenty for one quad, and a Mac with two
            // never wakes the discrete one for the backdrop.
            power_preference: wgpu::PowerPreference::LowPower,
            compatible_surface: Some(&surface),
            ..Default::default()
        }))
        .map_err(|err| format!("backdrop adapter: {err}"))?;

        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("limelight-backdrop"),
            required_limits: wgpu::Limits::downlevel_defaults().using_resolution(adapter.limits()),
            ..Default::default()
        }))
        .map_err(|err| format!("backdrop device: {err}"))?;

        let caps = surface.get_capabilities(&adapter);
        // A plain (non-sRGB) format, so the tint's sRGB values reach the
        // screen as the CSS on Windows would paint them.
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| f.remove_srgb_suffix() == *f)
            .or_else(|| caps.formats.first().copied())
            .ok_or("backdrop surface has no formats")?;
        let alpha_mode = [
            wgpu::CompositeAlphaMode::PreMultiplied,
            wgpu::CompositeAlphaMode::PostMultiplied,
        ]
        .into_iter()
        .find(|mode| caps.alpha_modes.contains(mode))
        .unwrap_or(caps.alpha_modes[0]);
        let premultiplied = alpha_mode == wgpu::CompositeAlphaMode::PreMultiplied;

        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width: width.max(1),
            height: height.max(1),
            present_mode: wgpu::PresentMode::Fifo,
            // Two drawables rather than three: it only redraws on change.
            desired_maximum_frame_latency: 1,
            alpha_mode,
            view_formats: Vec::new(),
            color_space: wgpu::SurfaceColorSpace::Auto,
        };
        surface.configure(&device, &config);

        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("limelight-backdrop"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let uniforms = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("limelight-backdrop-uniforms"),
            size: std::mem::size_of::<Uniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("limelight-backdrop"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Buffer {
                    ty: wgpu::BufferBindingType::Uniform,
                    has_dynamic_offset: false,
                    min_binding_size: None,
                },
                count: None,
            }],
        });
        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("limelight-backdrop"),
            layout: &layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: uniforms.as_entire_binding(),
            }],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("limelight-backdrop"),
            bind_group_layouts: &[Some(&layout)],
            ..Default::default()
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("limelight-backdrop"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                buffers: &[],
                compilation_options: Default::default(),
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                targets: &[Some(wgpu::ColorTargetState {
                    format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
                compilation_options: Default::default(),
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview_mask: None,
            cache: None,
        });

        Ok(Self {
            surface,
            config,
            pipeline,
            uniforms,
            bind_group,
            premultiplied,
            params: BackdropParams::default(),
            queue,
            device,
            _adapter: adapter,
            _instance: instance,
        })
    }

    /// The adapter's name and backend, for the log.
    pub fn describe(&self) -> String {
        let info = self._adapter.get_info();
        format!("{} ({:?})", info.name, info.backend)
    }

    pub fn set_params(&mut self, params: BackdropParams) {
        self.params = params;
    }

    /// Follows the view's size in physical pixels. Returns whether it changed.
    pub fn resize(&mut self, width: u32, height: u32) -> bool {
        let (width, height) = (width.max(1), height.max(1));
        if width == self.config.width && height == self.config.height {
            return false;
        }
        self.config.width = width;
        self.config.height = height;
        self.surface.configure(&self.device, &self.config);
        true
    }

    /// Draws one frame with the current parameters.
    pub fn render(&mut self) {
        let frame = match self.surface.get_current_texture() {
            wgpu::CurrentSurfaceTexture::Success(frame)
            | wgpu::CurrentSurfaceTexture::Suboptimal(frame) => frame,
            wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
                self.surface.configure(&self.device, &self.config);
                match self.surface.get_current_texture() {
                    wgpu::CurrentSurfaceTexture::Success(frame)
                    | wgpu::CurrentSurfaceTexture::Suboptimal(frame) => frame,
                    _ => return,
                }
            }
            _ => return,
        };

        let p = self.params;
        let (sheen, grain) = if p.dark { (0.018, 0.014) } else { (0.012, 0.010) };
        let uniforms = Uniforms {
            tint: [p.tint[0], p.tint[1], p.tint[2], p.alpha.clamp(0.0, 1.0)],
            shape: [self.config.width as f32, self.config.height as f32, sheen, grain],
            flags: [if self.premultiplied { 1.0 } else { 0.0 }, 0.0, 0.0, 0.0],
        };
        self.queue
            .write_buffer(&self.uniforms, 0, bytemuck::bytes_of(&uniforms));

        let view = frame
            .texture
            .create_view(&wgpu::TextureViewDescriptor::default());
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("limelight-backdrop"),
            });
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("limelight-backdrop"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &view,
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                ..Default::default()
            });
            pass.set_pipeline(&self.pipeline);
            pass.set_bind_group(0, &self.bind_group, &[]);
            pass.draw(0..3, 0..1);
        }
        self.queue.submit([encoder.finish()]);
        self.queue.present(frame);
    }
}
