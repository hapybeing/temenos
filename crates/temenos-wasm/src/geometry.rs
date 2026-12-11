//! Procedural Ancient Greek architectural & sculptural 3D mesh generators.
use crate::math::{clamp, fbm3, lerp, Vec3, TAU};
use core::f32::consts::PI;

#[derive(Default)]
pub struct MeshData {
    pub positions: Vec<f32>,
    pub normals: Vec<f32>,
    pub uvs: Vec<f32>,
    pub curvatures: Vec<f32>,
    pub indices: Vec<u32>,
}

impl MeshData {
    pub fn new() -> Self { Self::default() }
    #[inline]
    pub fn push_vertex(&mut self, p: Vec3, n: Vec3, u: f32, v: f32, curv: f32) -> u32 {
        let idx = (self.positions.len() / 3) as u32;
        self.positions.extend_from_slice(&[p.x, p.y, p.z]);
        self.normals.extend_from_slice(&[n.x, n.y, n.z]);
        self.uvs.extend_from_slice(&[u, v]);
        self.curvatures.push(curv);
        idx
    }
    #[inline]
    pub fn push_tri(&mut self, a: u32, b: u32, c: u32) {
        self.indices.extend_from_slice(&[a, b, c]);
    }
    #[inline]
    pub fn push_quad(&mut self, a: u32, b: u32, c: u32, d: u32) {
        self.push_tri(a, b, c);
        self.push_tri(a, c, d);
    }
    pub fn recompute_normals(&mut self) {
        let n_verts = self.positions.len() / 3;
        self.normals.clear();
        self.normals.resize(n_verts * 3, 0.0);
        for tri in self.indices.chunks_exact(3) {
            let i0 = tri[0] as usize * 3;
            let i1 = tri[1] as usize * 3;
            let i2 = tri[2] as usize * 3;
            let p0 = Vec3::new(self.positions[i0], self.positions[i0 + 1], self.positions[i0 + 2]);
            let p1 = Vec3::new(self.positions[i1], self.positions[i1 + 1], self.positions[i1 + 2]);
            let p2 = Vec3::new(self.positions[i2], self.positions[i2 + 1], self.positions[i2 + 2]);
            let fnrm = p1.sub(p0).cross(p2.sub(p0));
            for &idx in &[i0, i1, i2] {
                self.normals[idx] += fnrm.x;
                self.normals[idx + 1] += fnrm.y;
                self.normals[idx + 2] += fnrm.z;
            }
        }
        for i in 0..n_verts {
            let k = i * 3;
            let n = Vec3::new(self.normals[k], self.normals[k + 1], self.normals[k + 2]).normalize();
            self.normals[k] = n.x; self.normals[k + 1] = n.y; self.normals[k + 2] = n.z;
        }
    }
    pub fn add_box(&mut self, center: Vec3, half: Vec3, curv: f32) {
        let faces: [([f32; 3], [[f32; 3]; 4]); 6] = [
            ([0.0, 1.0, 0.0], [[-1.0, 1.0, -1.0], [-1.0, 1.0, 1.0], [1.0, 1.0, 1.0], [1.0, 1.0, -1.0]]),
            ([0.0, -1.0, 0.0], [[-1.0, -1.0, 1.0], [-1.0, -1.0, -1.0], [1.0, -1.0, -1.0], [1.0, -1.0, 1.0]]),
            ([1.0, 0.0, 0.0], [[1.0, -1.0, 1.0], [1.0, -1.0, -1.0], [1.0, 1.0, -1.0], [1.0, 1.0, 1.0]]),
            ([-1.0, 0.0, 0.0], [[-1.0, -1.0, -1.0], [-1.0, -1.0, 1.0], [-1.0, 1.0, 1.0], [-1.0, 1.0, -1.0]]),
            ([0.0, 0.0, 1.0], [[-1.0, -1.0, 1.0], [1.0, -1.0, 1.0], [1.0, 1.0, 1.0], [-1.0, 1.0, 1.0]]),
            ([0.0, 0.0, -1.0], [[1.0, -1.0, -1.0], [-1.0, -1.0, -1.0], [-1.0, 1.0, -1.0], [1.0, 1.0, -1.0]]),
        ];
        let uvs = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
        for (fnrm, corners) in &faces {
            let n = Vec3::new(fnrm[0], fnrm[1], fnrm[2]);
            let base = (self.positions.len() / 3) as u32;
            for (k, c) in corners.iter().enumerate() {
                let p = Vec3::new(center.x + c[0] * half.x, center.y + c[1] * half.y, center.z + c[2] * half.z);
                self.push_vertex(p, n, uvs[k][0], uvs[k][1], curv);
            }
            self.push_quad(base, base + 1, base + 2, base + 3);
        }
    }
    pub fn add_lathe(&mut self, profile: &[(f32, f32, f32)], segs: usize, offset: Vec3) {
        let rings = profile.len();
        if rings < 2 || segs < 3 { return; }
        let base = (self.positions.len() / 3) as u32;
        let stride = (segs + 1) as u32;
        for (j, &(r, y, curv)) in profile.iter().enumerate() {
            let v = j as f32 / (rings - 1) as f32;
            for i in 0..=segs {
                let u = i as f32 / segs as f32;
                let (s, c) = (u * TAU).sin_cos();
                self.push_vertex(Vec3::new(offset.x + r * c, offset.y + y, offset.z + r * s), Vec3::new(c, 0.0, s), u, v, curv);
            }
        }
        for j in 0..(rings as u32 - 1) {
            for i in 0..(segs as u32) {
                let a = base + j * stride + i;
                self.push_quad(a, a + stride, a + stride + 1, a + 1);
            }
        }
    }
}

pub fn build_doric_column() -> MeshData {
    let mut m = MeshData::new();
    let h_shaft = 4.95_f32;
    let r0 = 0.42_f32;
    let taper = 0.22_f32;
    let entasis = 0.018_f32;
    let n_flutes = 20.0_f32;
    let radial_segs = 80_usize;
    let height_segs = 24_usize;
    let base = (m.positions.len() / 3) as u32;
    let stride = (radial_segs + 1) as u32;

    for j in 0..=height_segs {
        let v = j as f32 / height_segs as f32;
        let y = v * h_shaft;
        let r_base = r0 * ((1.0 - taper * v) + entasis * (PI * v.powf(0.85)).sin());
        let flute_depth = 0.052 * r_base * (1.0 - 0.15 * v);
        for i in 0..=radial_segs {
            let u = i as f32 / radial_segs as f32;
            let theta = u * TAU;
            let lobe = (n_flutes * theta * 0.5).cos().abs();
            let chip = 0.0022 * fbm3(Vec3::new(theta.cos() * 4.0, y * 1.8, theta.sin() * 4.0));
            let r = r_base - flute_depth * (1.0 - lobe) + chip;
            let (s, c) = theta.sin_cos();
            let curv = lerp(-0.55, 0.65, lobe.powf(1.8));
            m.push_vertex(Vec3::new(r * c, y, r * s), Vec3::new(c, 0.0, s), u * 4.0, v * 5.0, curv);
        }
    }
    for j in 0..(height_segs as u32) {
        for i in 0..(radial_segs as u32) {
            let a = base + j * stride + i;
            m.push_quad(a, a + stride, a + stride + 1, a + 1);
        }
    }

    let r_top = r0 * (1.0 - taper);
    let r_ech_top = r0 * 1.12;
    let mut ech_profile = Vec::new();
    for k in 0..6 {
        let y = h_shaft + k as f32 * 0.018;
        ech_profile.push((r_top + if k % 2 == 1 { 0.022 } else { 0.004 }, y, if k % 2 == 1 { 0.75 } else { -0.45 }));
    }
    let ech_y0 = h_shaft + 0.11;
    let ech_h = 0.24;
    for k in 0..=10 {
        let t = k as f32 / 10.0;
        let r = r_top + (r_ech_top - r_top) * (1.0 - (1.0 - t).powi(3));
        ech_profile.push((r, ech_y0 + t * ech_h, lerp(-0.1, 0.45, t)));
    }
    m.add_lathe(&ech_profile, 36, Vec3::zero());
    m.recompute_normals();
    m.add_box(Vec3::new(0.0, ech_y0 + ech_h + 0.095, 0.0), Vec3::new(r0 * 1.18, 0.095, r0 * 1.18), 0.35);
    m
}

pub fn build_stylobate() -> MeshData {
    let mut m = MeshData::new();
    let r_ext = 7.38_f32;
    let segs = 96_usize;
    for &(r, y0, y1, curv) in &[(r_ext + 0.92, -0.96, -0.64, 0.25), (r_ext + 0.46, -0.64, -0.32, 0.30), (r_ext, -0.32, 0.0, 0.35)] {
        m.add_lathe(&[(r, y0, -0.2), (r, y1, curv), (r - 0.52, y1, 0.1)], segs, Vec3::zero());
    }
    m.recompute_normals();
    m
}

pub fn build_roof_petal() -> MeshData {
    let mut m = MeshData::new();
    m.add_box(Vec3::new(-2.4, 0.6, 0.0), Vec3::new(2.4, 0.08, 0.65), 0.35);
    m
}

pub fn build_antikythera_gear(teeth: usize, pitch_radius: f32, thickness: f32) -> MeshData {
    let mut m = MeshData::new();
    let tooth_h = (TAU * pitch_radius / teeth as f32) * 0.82;
    let r_root = pitch_radius - tooth_h * 0.48;
    let r_tip = pitch_radius + tooth_h * 0.52;
    let r_inner = r_root * 0.78;
    let half_t = thickness * 0.5;
    let n_pts = teeth * 2;
    let (mut rt_o, mut rb_o, mut rt_i, mut rb_i) = (Vec::with_capacity(n_pts), Vec::with_capacity(n_pts), Vec::with_capacity(n_pts), Vec::with_capacity(n_pts));
    for i in 0..n_pts {
        let (s, c) = ((i as f32 / n_pts as f32) * TAU).sin_cos();
        let is_tip = i % 2 == 1;
        let r = if is_tip { r_tip } else { r_root };
        let curv = if is_tip { 0.85 } else { -0.45 };
        rt_o.push(m.push_vertex(Vec3::new(r * c, half_t, r * s), Vec3::new(0.0, 1.0, 0.0), 0.5, 0.5, curv));
        rb_o.push(m.push_vertex(Vec3::new(r * c, -half_t, r * s), Vec3::new(0.0, -1.0, 0.0), 0.5, 0.5, curv));
        rt_i.push(m.push_vertex(Vec3::new(r_inner * c, half_t, r_inner * s), Vec3::new(0.0, 1.0, 0.0), 0.5, 0.5, -0.25));
        rb_i.push(m.push_vertex(Vec3::new(r_inner * c, -half_t, r_inner * s), Vec3::new(0.0, -1.0, 0.0), 0.5, 0.5, -0.25));
    }
    for i in 0..n_pts {
        let j = (i + 1) % n_pts;
        m.push_quad(rt_i[i], rt_i[j], rt_o[j], rt_o[i]);
        m.push_quad(rb_o[i], rb_o[j], rb_i[j], rb_i[i]);
        m.push_quad(rb_o[i], rt_o[i], rt_o[j], rb_o[j]);
        m.push_quad(rt_i[i], rb_i[i], rb_i[j], rt_i[j]);
    }
    let spoke_w = (r_inner * 0.13).max(0.035);
    m.add_box(Vec3::zero(), Vec3::new(r_inner * 1.02, half_t * 0.82, spoke_w), 0.30);
    m.add_box(Vec3::zero(), Vec3::new(spoke_w, half_t * 0.82, r_inner * 1.02), 0.30);
    let hub_r = (r_inner * 0.24).max(0.08);
    m.add_lathe(&[(hub_r, -half_t * 1.5, 0.4), (hub_r, half_t * 1.5, 0.6), (hub_r * 0.35, half_t * 1.5, 0.2)], 20, Vec3::zero());
    m.recompute_normals();
    m
}

pub fn build_delphic_tripod() -> MeshData {
    let mut m = MeshData::new();
    m.add_lathe(&[(0.45, 0.0, 0.3), (0.68, 1.5, 0.6), (0.72, 1.68, 0.8)], 24, Vec3::zero());
    m.recompute_normals();
    m
}

pub fn build_marble_wing() -> MeshData {
    let mut m = MeshData::new();
    let (p0, p1, p2, p3) = (Vec3::new(0.0, 0.0, 0.0), Vec3::new(0.85, 1.45, -0.35), Vec3::new(2.25, 2.35, -0.75), Vec3::new(3.45, 2.65, -0.55));
    let bezier = |t: f32| -> Vec3 {
        let u = 1.0 - t;
        p0.scale(u * u * u).add(p1.scale(3.0 * u * u * t)).add(p2.scale(3.0 * u * t * t)).add(p3.scale(t * t * t))
    };
    for &(count, t_min, t_max, max_len, width, z_off) in &[(14, 0.08, 0.82, 0.62, 0.14, 0.12), (18, 0.10, 0.92, 1.25, 0.15, 0.04), (22, 0.14, 1.00, 1.95, 0.13, -0.05)] {
        for i in 0..count {
            let frac = i as f32 / (count - 1).max(1) as f32;
            let t = lerp(t_min, t_max, frac);
            let root = bezier(t);
            let spar_dir = bezier((t + 0.03).min(1.0)).sub(root).normalize();
            let sweep = lerp(-1.15, -0.18, frac);
            let f_dir = Vec3::new(spar_dir.x * sweep.cos() - spar_dir.y * sweep.sin(), spar_dir.x * sweep.sin() + spar_dir.y * sweep.cos() - 0.35 * (1.0 - frac), -0.25 - 0.18 * frac).normalize();
            let side = f_dir.cross(Vec3::new(0.0, 0.0, 1.0)).normalize();
            let normal = side.cross(f_dir).normalize();
            let f_len = max_len * (0.48 + 0.52 * (PI * clamp(frac * 0.92 + 0.08, 0.0, 1.0)).sin());
            let base_idx = (m.positions.len() / 3) as u32;
            for s in 0..=5 {
                let u = s as f32 / 5.0;
                let w = width * (PI * u).sin().powf(0.62).max(0.012);
                let center = root.add(Vec3::new(0.0, 0.0, z_off)).add(f_dir.scale(u * f_len)).add(normal.scale(0.065 * u * (1.0 - u) * f_len));
                m.push_vertex(center.sub(side.scale(w)), normal, 0.0, u, -0.25);
                m.push_vertex(center.add(normal.scale(0.022 * (1.0 - u * 0.6))), normal, 0.5, u, 0.72);
                m.push_vertex(center.add(side.scale(w)), normal, 1.0, u, -0.25);
            }
            for s in 0..5u32 {
                let r0 = base_idx + s * 3;
                let r1 = base_idx + (s + 1) * 3;
                m.push_quad(r0, r0 + 1, r1 + 1, r1);
                m.push_quad(r0 + 1, r0 + 2, r1 + 2, r1 + 1);
                m.push_quad(r1, r1 + 1, r0 + 1, r0);
                m.push_quad(r1 + 1, r1 + 2, r0 + 2, r0 + 1);
            }
        }
    }
    m.recompute_normals();
    m
}

pub fn build_amphora() -> MeshData {
    let mut m = MeshData::new();
    m.add_lathe(&[(0.16, 0.0, 0.45), (0.39, 0.68, 0.30), (0.14, 1.05, -0.35), (0.24, 1.28, 0.75)], 24, Vec3::zero());
    m.recompute_normals();
    m
}

pub fn build_solar_gnomon() -> MeshData {
    let mut m = MeshData::new();
    m.add_lathe(&[(1.65, 0.0, 0.35), (1.42, 0.34, 0.55), (0.28, 0.52, 0.35)], 36, Vec3::zero());
    m.recompute_normals();
    m
}
