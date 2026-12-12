// Limelight's window backdrop on macOS, drawn by wgpu on Metal
// (crates/limelight-platform/src/macos/renderer.rs).

struct Uniforms {
    tint: vec4<f32>,
    shape: vec4<f32>,
    flags: vec4<f32>,
};

@group(0) @binding(0) var<uniform> u: Uniforms;

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    // One triangle that covers the whole target.
    let x = f32((index << 1u) & 2u);
    let y = f32(index & 2u);
    return vec4<f32>(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}

fn hash(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(0.1031, 0.1030));
    let r = q + dot(q, q.yx + 33.33);
    return fract((r.x + r.y) * r.x);
}

@fragment
fn fs_main(@builtin(position) pos: vec4<f32>) -> @location(0) vec4<f32> {
    let size = max(u.shape.xy, vec2<f32>(1.0, 1.0));
    let t = pos.y / size.y;
    // Lighter at the top edge, as light falls on a pane of glass.
    let sheen = u.shape.z * (1.0 - t) * (1.0 - t);
    // Fine, static grain: a fixed pattern per physical pixel.
    let grain = (hash(floor(pos.xy)) - 0.5) * u.shape.w;
    let rgb = clamp(u.tint.rgb + vec3<f32>(sheen + grain), vec3<f32>(0.0), vec3<f32>(1.0));
    let a = u.tint.a;
    if (u.flags.x > 0.5) {
        return vec4<f32>(rgb * a, a);
    }
    return vec4<f32>(rgb, a);
}
