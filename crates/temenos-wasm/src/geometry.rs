//! Procedural Ancient Greek architectural & sculptural 3D mesh generators.
//! Every mesh outputs flat `positions`, `normals`, `uvs`, `curvatures`, and `indices`
//! buffers for zero-copy streaming into WebGL2 / Three.js BufferGeometries.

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
    pub fn new() -> Self {
        Self::default()
    }

    #[inline]
    pub fn push_vertex(&mut self, p: Vec3, n: Vec3, u: f32, v: f32, curv: f32) -> u32 {
        let idx = (self.positions.len() / 3) as u32;
        self.positions.push(p.x);
        self.positions.push(p.y);
        self.positions.push(p.z);
        self.normals.push(n.x);
        self.normals.push(n.y);
        self.normals.push(n.z);
        self.uvs.push(u);
        self.uvs.push(v);
        self.curvatures.push(curv);
        idx
    }

    #[inline]
    pub fn push_tri(&mut self, a: u32, b: u32, c: u32) {
        self.indices.push(a);
        self.indices.push(b);
        self.indices.push(c);
    }

    #[inline]
    pub fn push_quad(&mut self, a: u32, b: u32, c: u32, d: u32) {
        self.push_tri(a, b, c);
        self.push_tri(a, c, d);
    }

    /// Recomputes smooth area-weighted vertex normals from triangle geometry.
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
            self.normals[k] = n.x;
            self.normals[k + 1] = n.y;
            self.normals[k + 2] = n.z;
        }
    }

    /// Append a box with clean flat normals and edge-ridge curvature.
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
                let p = Vec3::new(
                    center.x + c[0] * half.x,
                    center.y + c[1] * half.y,
                    center.z + c[2] * half.z,
                );
                self.push_vertex(p, n, uvs[k][0], uvs[k][1], curv);
            }
            self.push_quad(base, base + 1, base + 2, base + 3);
        }
    }

    /// Append a surface of revolution around the Y axis from profile `(r, y, curv)`.
    pub fn add_lathe(&mut self, profile: &[(f32, f32, f32)], segs: usize, offset: Vec3) {
        let rings = profile.len();
        if rings < 2 || segs < 3 {
            return;
        }
        let base = (self.positions.len() / 3) as u32;
        let stride = (segs + 1) as u32;

        for (j, &(r, y, curv)) in profile.iter().enumerate() {
            let v = j as f32 / (rings - 1) as f32;
            for i in 0..=segs {
                let u = i as f32 / segs as f32;
                let th = u * TAU;
                let (s, c) = th.sin_cos();
                let p = Vec3::new(offset.x + r * c, offset.y + y, offset.z + r * s);
                let n = Vec3::new(c, 0.0, s);
                self.push_vertex(p, n, u, v, curv);
            }
        }

        for j in 0..(rings as u32 - 1) {
            for i in 0..(segs as u32) {
                let a = base + j * stride + i;
                let b = base + j * stride + i + 1;
                let c = base + (j + 1) * stride + i + 1;
                let d = base + (j + 1) * stride + i;
                self.push_quad(a, d, c, b);
            }
        }
    }
}

/// 1. Parametric Classical Doric Column (Tholos of Athena Pronaia at Delphi).
///    - 20 sharp-arris flutes
///    - Authentic entasis bulge peaking near v = 0.38
///    - 3 necking annulets + hyperbolic echinus + square abacus
///    - Per-vertex discrete curvature for weathering/patina shaders
pub fn build_doric_column() -> MeshData {
    let mut m = MeshData::new();

    let h_shaft: f32 = 4.95;
    let r0: f32 = 0.42;
    let taper: f32 = 0.22;
    let entasis: f32 = 0.018;
    let n_flutes: f32 = 20.0;
    let radial_segs: usize = 80; // 4 segments per flute for crisp arrises
    let height_segs: usize = 24;

    // --- Fluted Shaft ---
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
            // Sharp Doric arris at lobe ~ 1, concave channel at lobe ~ 0
            let r_fluted = r_base - flute_depth * (1.0 - lobe);
            // Subtle ancient chisel micro-erosion
            let chip = 0.0022 * fbm3(Vec3::new(theta.cos() * 4.0, y * 1.8, theta.sin() * 4.0));
            let r = r_fluted + chip;
            let (s, c) = theta.sin_cos();

            // Curvature: +0.65 on sharp arris ridges, -0.55 inside flute hollows
            let curv = lerp(-0.55, 0.65, lobe.powf(1.8));
            m.push_vertex(Vec3::new(r * c, y, r * s), Vec3::new(c, 0.0, s), u * 4.0, v * 5.0, curv);
        }
    }

    for j in 0..(height_segs as u32) {
        for i in 0..(radial_segs as u32) {
            let a = base + j * stride + i;
            let b = base + j * stride + i + 1;
            let c = base + (j + 1) * stride + i + 1;
            let d = base + (j + 1) * stride + i;
            m.push_quad(a, d, c, b);
        }
    }

    // --- Necking Annulets + Hyperbolic Echinus ---
    let r_top = r0 * (1.0 - taper);
    let r_ech_top = r0 * 1.12;
    let mut ech_profile: Vec<(f32, f32, f32)> = Vec::new();
    // 3 crisp annulet rings
    for k in 0..6 {
        let y = h_shaft + k as f32 * 0.018;
        let r = r_top + if k % 2 == 1 { 0.022 } else { 0.004 };
        let curv = if k % 2 == 1 { 0.75 } else { -0.45 };
        ech_profile.push((r, y, curv));
    }
    // Convex hyperbolic echinus sweep
    let ech_y0 = h_shaft + 0.11;
    let ech_h = 0.24;
    for k in 0..=10 {
        let t = k as f32 / 10.0;
        let curve = 1.0 - (1.0 - t).powi(3);
        let r = r_top + (r_ech_top - r_top) * curve;
        let y = ech_y0 + t * ech_h;
        ech_profile.push((r, y, lerp(-0.1, 0.45, t)));
    }
    m.add_lathe(&ech_profile, 36, Vec3::zero());

    m.recompute_normals();

    // --- Square Abacus (added after recompute_normals so its faces stay razor crisp) ---
    let abacus_h = 0.19;
    let abacus_half = r0 * 1.18;
    m.add_box(
        Vec3::new(0.0, ech_y0 + ech_h + abacus_h * 0.5, 0.0),
        Vec3::new(abacus_half, abacus_h * 0.5, abacus_half),
        0.35,
    );

    m
}

/// 2. Circular 3-Step Crepidoma & Cambered Stylobate of the Tholos of Delphi (R_ext = 7.38 m).
pub fn build_stylobate() -> MeshData {
    let mut m = MeshData::new();
    let r_ext: f32 = 7.38;
    let segs: usize = 96;

    // Three stepped rings (crepidoma) + outer plinth
    let steps: [(f32, f32, f32, f32); 3] = [
        (r_ext + 0.92, -0.96, -0.64, 0.25),
        (r_ext + 0.46, -0.64, -0.32, 0.30),
        (r_ext, -0.32, 0.0, 0.35),
    ];

    for &(r, y0, y1, curv) in &steps {
        let prof = [
            (r, y0, -0.2),
            (r, y1, curv),
            (r - 0.52, y1, 0.1),
        ];
        m.add_lathe(&prof, segs, Vec3::zero());
    }

    // Cambered top floor disk (radial rings from inner well R=2.35 to R=7.38)
    // Leaves central ceremonial well (R < 2.35) recessed slightly for the relics & water sheet
    let radial_rings = [2.35_f32, 2.55, 3.6, 4.9, 6.2, r_ext];
    let base = (m.positions.len() / 3) as u32;
    let stride = (segs + 1) as u32;

    for (j, &r) in radial_rings.iter().enumerate() {
        // Authentic Greek parabolic stylobate camber
        let camber = 0.032 * (1.0 - (r * r) / (r_ext * r_ext));
        let y = if j == 0 { -0.14 } else { camber };
        let curv = if j == 1 || j == 5 { 0.5 } else { 0.0 };
        for i in 0..=segs {
            let u = i as f32 / segs as f32;
            let th = u * TAU;
            let (s, c) = th.sin_cos();
            m.push_vertex(
                Vec3::new(r * c, y, r * s),
                Vec3::new(0.0, 1.0, 0.0),
                r * c * 0.25,
                r * s * 0.25,
                curv,
            );
        }
    }

    for j in 0..(radial_rings.len() as u32 - 1) {
        for i in 0..(segs as u32) {
            let a = base + j * stride + i;
            let b = base + j * stride + i + 1;
            let c = base + (j + 1) * stride + i + 1;
            let d = base + (j + 1) * stride + i;
            m.push_quad(a, b, c, d);
        }
    }

    // Recessed Eleusinian limestone inner basin floor (y = -0.14)
    let center_idx = m.push_vertex(Vec3::new(0.0, -0.14, 0.0), Vec3::new(0.0, 1.0, 0.0), 0.0, 0.0, -0.2);
    let rim_base = (m.positions.len() / 3) as u32;
    for i in 0..=segs {
        let th = (i as f32 / segs as f32) * TAU;
        let (s, c) = th.sin_cos();
        m.push_vertex(
            Vec3::new(2.38 * c, -0.14, 2.38 * s),
            Vec3::new(0.0, 1.0, 0.0),
            c * 0.5,
            s * 0.5,
            -0.3,
        );
    }
    for i in 0..(segs as u32) {
        m.push_tri(center_idx, rim_base + i + 1, rim_base + i);
    }

    // Classical Architrave & Cornice Entablature Ring above the 20 columns (y = 5.48..6.35)
    let ent_prof = [
        (6.48, 5.49, 0.35),
        (7.12, 5.49, 0.45),
        (7.12, 5.88, 0.20),
        (7.24, 5.92, 0.55),
        (7.24, 6.26, 0.25),
        (7.42, 6.32, 0.65),
        (7.42, 6.44, 0.55),
        (6.44, 6.44, 0.25),
        (6.48, 5.49, 0.35),
    ];
    m.add_lathe(&ent_prof, 80, Vec3::zero());

    m.recompute_normals();
    m
}

/// 3. Single Articulated Conical Roof Petal (20 instanced around the Tholos).
///    Authentic 13.81° classical slope; pivots at outer entablature radius R=6.9 so
///    the sanctuary roof can physically bloom open toward the sky in Chapters IV & V.
pub fn build_roof_petal() -> MeshData {
    let mut m = MeshData::new();
    let sector = TAU / 20.0 * 0.92;
    let half_a = sector * 0.5;
    // Local origin is at hinge (R = 6.95, y = 6.42); extends inward (-X) to oculus (R = 2.15)
    let length = 4.85;
    let rise = length * (13.81_f32.to_radians()).tan();
    let thick = 0.16;

    let w0 = 6.95 * half_a; // outer half-width
    let w1 = 2.10 * half_a; // inner oculus half-width

    // Top face (4 corners) + Bottom face (4 corners)
    let p_out_l_top = Vec3::new(0.0, thick, -w0);
    let p_out_r_top = Vec3::new(0.0, thick, w0);
    let p_in_r_top = Vec3::new(-length, rise + thick, w1);
    let p_in_l_top = Vec3::new(-length, rise + thick, -w1);

    let p_out_l_bot = Vec3::new(0.0, 0.0, -w0);
    let p_out_r_bot = Vec3::new(0.0, 0.0, w0);
    let p_in_r_bot = Vec3::new(-length, rise, w1);
    let p_in_l_bot = Vec3::new(-length, rise, -w1);

    let mut add_quad_pts = |a: Vec3, b: Vec3, c: Vec3, d: Vec3, curv: f32| {
        let n = b.sub(a).cross(c.sub(a)).normalize();
        let i0 = m.push_vertex(a, n, 0.0, 0.0, curv);
        let i1 = m.push_vertex(b, n, 1.0, 0.0, curv);
        let i2 = m.push_vertex(c, n, 1.0, 1.0, curv);
        let i3 = m.push_vertex(d, n, 0.0, 1.0, curv);
        m.push_quad(i0, i1, i2, i3);
    };

    // Top, bottom, inner oculus rim, outer eaves, two sides
    add_quad_pts(p_out_l_top, p_in_l_top, p_in_r_top, p_out_r_top, 0.25);
    add_quad_pts(p_out_l_bot, p_out_r_bot, p_in_r_bot, p_in_l_bot, -0.35);
    add_quad_pts(p_in_l_bot, p_in_r_bot, p_in_r_top, p_in_l_top, 0.65);
    add_quad_pts(p_out_r_bot, p_out_l_bot, p_out_l_top, p_out_r_top, 0.55);
    add_quad_pts(p_out_l_bot, p_in_l_bot, p_in_l_top, p_out_l_top, 0.40);
    add_quad_pts(p_in_r_bot, p_out_r_bot, p_out_r_top, p_in_r_top, 0.40);

    // Architectural coffered rib on underside
    m.add_box(Vec3::new(-length * 0.5, rise * 0.5 - 0.04, 0.0), Vec3::new(length * 0.46, 0.06, 0.07), 0.5);

    m
}

/// 4. Procedural Hellenistic Antikythera Spur Gear with 60° Equilateral Triangular Teeth
///    and 4-spoke pierced bronze frame.
pub fn build_antikythera_gear(teeth: usize, pitch_radius: f32, thickness: f32) -> MeshData {
    let mut m = MeshData::new();
    let tooth_h = (TAU * pitch_radius / teeth as f32) * 0.82;
    let r_root = pitch_radius - tooth_h * 0.48;
    let r_tip = pitch_radius + tooth_h * 0.52;
    let r_inner = r_root * 0.78;
    let half_t = thickness * 0.5;

    // 2 vertices per tooth (root, tip) around circumference
    let n_pts = teeth * 2;
    let mut ring_top_out = Vec::with_capacity(n_pts);
    let mut ring_bot_out = Vec::with_capacity(n_pts);
    let mut ring_top_in = Vec::with_capacity(n_pts);
    let mut ring_bot_in = Vec::with_capacity(n_pts);

    for i in 0..n_pts {
        let th = (i as f32 / n_pts as f32) * TAU;
        let is_tip = i % 2 == 1;
        let r = if is_tip { r_tip } else { r_root };
        let (s, c) = th.sin_cos();
        let curv = if is_tip { 0.85 } else { -0.45 };

        ring_top_out.push(m.push_vertex(Vec3::new(r * c, half_t, r * s), Vec3::new(0.0, 1.0, 0.0), c * 0.5 + 0.5, s * 0.5 + 0.5, curv));
        ring_bot_out.push(m.push_vertex(Vec3::new(r * c, -half_t, r * s), Vec3::new(0.0, -1.0, 0.0), c * 0.5 + 0.5, s * 0.5 + 0.5, curv));
        ring_top_in.push(m.push_vertex(Vec3::new(r_inner * c, half_t, r_inner * s), Vec3::new(0.0, 1.0, 0.0), c * 0.35 + 0.5, s * 0.35 + 0.5, -0.25));
        ring_bot_in.push(m.push_vertex(Vec3::new(r_inner * c, -half_t, r_inner * s), Vec3::new(0.0, -1.0, 0.0), c * 0.35 + 0.5, s * 0.35 + 0.5, -0.25));
    }

    for i in 0..n_pts {
        let j = (i + 1) % n_pts;
        // Top & bottom annular faces (clean flat normals)
        m.push_quad(ring_top_in[i], ring_top_in[j], ring_top_out[j], ring_top_out[i]);
        m.push_quad(ring_bot_out[i], ring_bot_out[j], ring_bot_in[j], ring_bot_in[i]);

        // Separate vertices for razor-sharp machined outer tooth flanks
        let th_i = (i as f32 / n_pts as f32) * TAU;
        let th_j = (j as f32 / n_pts as f32) * TAU;
        let ri = if i % 2 == 1 { r_tip } else { r_root };
        let rj = if j % 2 == 1 { r_tip } else { r_root };
        let (si, ci) = th_i.sin_cos();
        let (sj, cj) = th_j.sin_cos();
        let p_bi = Vec3::new(ri * ci, -half_t, ri * si);
        let p_ti = Vec3::new(ri * ci, half_t, ri * si);
        let p_tj = Vec3::new(rj * cj, half_t, rj * sj);
        let p_bj = Vec3::new(rj * cj, -half_t, rj * sj);
        let fn_out = p_ti.sub(p_bi).cross(p_bj.sub(p_bi)).normalize();
        let a = m.push_vertex(p_bi, fn_out, 0.0, 0.0, 0.65);
        let b = m.push_vertex(p_ti, fn_out, 0.0, 1.0, 0.85);
        let c = m.push_vertex(p_tj, fn_out, 1.0, 1.0, 0.85);
        let d = m.push_vertex(p_bj, fn_out, 1.0, 0.0, 0.65);
        m.push_quad(a, b, c, d);

        // Inner rim wall (separate vertices)
        let q_ti = Vec3::new(r_inner * ci, half_t, r_inner * si);
        let q_bi = Vec3::new(r_inner * ci, -half_t, r_inner * si);
        let q_bj = Vec3::new(r_inner * cj, -half_t, r_inner * sj);
        let q_tj = Vec3::new(r_inner * cj, half_t, r_inner * sj);
        let fn_in = Vec3::new(-ci, 0.0, -si);
        let ia = m.push_vertex(q_ti, fn_in, 0.0, 1.0, -0.3);
        let ib = m.push_vertex(q_bi, fn_in, 0.0, 0.0, -0.3);
        let ic = m.push_vertex(q_bj, fn_in, 1.0, 0.0, -0.3);
        let id = m.push_vertex(q_tj, fn_in, 1.0, 1.0, -0.3);
        m.push_quad(ia, ib, ic, id);
    }

    // 4 Hellenistic cross spokes + central hub
    let spoke_w = (r_inner * 0.13).max(0.035);
    m.add_box(Vec3::zero(), Vec3::new(r_inner * 1.02, half_t * 0.82, spoke_w), 0.30);
    m.add_box(Vec3::zero(), Vec3::new(spoke_w, half_t * 0.82, r_inner * 1.02), 0.30);

    let hub_r = (r_inner * 0.24).max(0.08);
    let hub_prof = [
        (hub_r, -half_t * 1.5, 0.4),
        (hub_r, half_t * 1.5, 0.6),
        (hub_r * 0.35, half_t * 1.5, 0.2),
    ];
    m.add_lathe(&hub_prof, 20, Vec3::zero());

    m.recompute_normals();
    m
}

/// 5. Delphic Bronze Tripod Brazier & Sacred Omphalos Stone.
pub fn build_delphic_tripod() -> MeshData {
    let mut m = MeshData::new();

    // Hemispherical hammered cauldron (lebes) at y = 1.15..1.68
    let mut lebes = Vec::new();
    let r_bowl = 0.72;
    for k in 0..=14 {
        let t = k as f32 / 14.0;
        let ang = lerp(-PI * 0.48, 0.12, t);
        let r = r_bowl * ang.cos().max(0.02);
        let y = 1.58 + r_bowl * 0.62 * ang.sin();
        let curv = lerp(-0.3, 0.75, t);
        lebes.push((r, y, curv));
    }
    // Flared bronze lip
    lebes.push((r_bowl * 1.08, 1.70, 0.85));
    lebes.push((r_bowl * 0.96, 1.66, 0.45));
    m.add_lathe(&lebes, 36, Vec3::zero());

    // Three C3-symmetric fluted bronze legs + lion-paw feet
    for leg in 0..3 {
        let th = leg as f32 * TAU / 3.0;
        let (s, c) = th.sin_cos();
        let segs = 12;
        for k in 0..segs {
            let t0 = k as f32 / segs as f32;
            let t1 = (k + 1) as f32 / segs as f32;
            let tm = 0.5 * (t0 + t1);
            let r_leg = lerp(0.84, 0.64, tm);
            let y_m = lerp(0.04, 1.54, tm);
            let w = lerp(0.065, 0.042, tm);
            m.add_box(Vec3::new(r_leg * c, y_m, r_leg * s), Vec3::new(w, 0.08, w), 0.55);
        }
        // Lion-paw plinth foot
        m.add_box(Vec3::new(0.86 * c, 0.05, 0.86 * s), Vec3::new(0.11, 0.05, 0.11), 0.65);
    }

    // Horizontal bracing ring at y = 0.68
    let brace_segs = 36;
    for i in 0..brace_segs {
        let th = (i as f32 / brace_segs as f32) * TAU;
        let (s, c) = th.sin_cos();
        m.add_box(Vec3::new(0.75 * c, 0.68, 0.75 * s), Vec3::new(0.035, 0.028, 0.085), 0.4);
    }

    // Sacred Omphalos ovoid stone nestled beneath the tripod (y = 0.0..0.92)
    let mut omphalos = Vec::new();
    for k in 0..=16 {
        let t = k as f32 / 16.0;
        let y = t * 0.92;
        let r = 0.46 * (PI * t.powf(0.72)).sin().max(0.01);
        let curv = 0.25 + 0.35 * (t * 24.0).sin().abs(); // sculpted braided agrenon relief
        omphalos.push((r, y, curv));
    }
    m.add_lathe(&omphalos, 32, Vec3::zero());

    m.recompute_normals();
    m
}

/// 6. Sculpted Parian Marble Wing (Nike of Samothrace / Icarus)
///    Swept cubic Bézier spar + 3 overlapping tiers of parametric aerodynamic feathers.
pub fn build_marble_wing() -> MeshData {
    let mut m = MeshData::new();

    // Cubic Bézier wing spar from root (0,0,0) sweeping up and outward (+X, +Y, -Z)
    let p0 = Vec3::new(0.0, 0.0, 0.0);
    let p1 = Vec3::new(0.85, 1.45, -0.35);
    let p2 = Vec3::new(2.25, 2.35, -0.75);
    let p3 = Vec3::new(3.45, 2.65, -0.55);

    let bezier = |t: f32| -> Vec3 {
        let u = 1.0 - t;
        p0.scale(u * u * u)
            .add(p1.scale(3.0 * u * u * t))
            .add(p2.scale(3.0 * u * t * t))
            .add(p3.scale(t * t * t))
    };

    // 3 overlapping feather tiers: Coverts (short, thick), Secondaries (mid), Primaries (long, sweeping)
    let tiers: [(usize, f32, f32, f32, f32, f32); 3] = [
        (14, 0.08, 0.82, 0.62, 0.14, 0.12),  // Coverts (front)
        (18, 0.10, 0.92, 1.25, 0.15, 0.04),  // Secondaries (mid)
        (22, 0.14, 1.00, 1.95, 0.13, -0.05), // Primaries (swept back)
    ];

    for &(count, t_min, t_max, max_len, width, z_off) in &tiers {
        for i in 0..count {
            let frac = i as f32 / (count - 1).max(1) as f32;
            let t = lerp(t_min, t_max, frac);
            let root = bezier(t);
            let ahead = bezier((t + 0.03).min(1.0));
            let spar_dir = ahead.sub(root).normalize();
            // Feather sweeps downward and backward relative to the spar
            let sweep_angle = lerp(-1.15, -0.18, frac);
            let feather_dir = Vec3::new(
                spar_dir.x * sweep_angle.cos() - spar_dir.y * sweep_angle.sin(),
                spar_dir.x * sweep_angle.sin() + spar_dir.y * sweep_angle.cos() - 0.35 * (1.0 - frac),
                -0.25 - 0.18 * frac,
            )
            .normalize();
            let side = feather_dir.cross(Vec3::new(0.0, 0.0, 1.0)).normalize();
            let normal = side.cross(feather_dir).normalize();

            let f_len = max_len * (0.48 + 0.52 * (PI * clamp(frac * 0.92 + 0.08, 0.0, 1.0)).sin());
            let segs = 5;
            let base_idx = (m.positions.len() / 3) as u32;

            for s in 0..=segs {
                let u = s as f32 / segs as f32;
                let w = width * (PI * u).sin().powf(0.62).max(0.012);
                let arch = 0.065 * u * (1.0 - u) * f_len;
                let center = root
                    .add(Vec3::new(0.0, 0.0, z_off))
                    .add(feather_dir.scale(u * f_len))
                    .add(normal.scale(arch));

                let p_l = center.sub(side.scale(w));
                let p_c = center.add(normal.scale(0.022 * (1.0 - u * 0.6)));
                let p_r = center.add(side.scale(w));

                let thick = 0.026 * (1.0 - u * 0.65);
                let p_c_back = center.sub(normal.scale(thick));
                m.push_vertex(p_l, normal, 0.0, u, -0.25);
                m.push_vertex(p_c, normal, 0.5, u, 0.78); // raised front marble rachis
                m.push_vertex(p_r, normal, 1.0, u, -0.25);
                m.push_vertex(p_c_back, normal.scale(-1.0), 0.5, u, -0.40); // sculpted back airfoil
            }

            for s in 0..(segs as u32) {
                let row0 = base_idx + s * 4;
                let row1 = base_idx + (s + 1) * 4;
                // Front convex feather face
                m.push_quad(row0, row0 + 1, row1 + 1, row1);
                m.push_quad(row0 + 1, row0 + 2, row1 + 2, row1 + 1);
                // Solid 3D back airfoil face (non-cancelling outward normals!)
                m.push_quad(row1, row1 + 3, row0 + 3, row0);
                m.push_quad(row1 + 3, row1 + 2, row0 + 2, row0 + 3);
            }
        }
    }

    m.recompute_normals();
    m
}

/// 7. Panathenaic Amphora (Surface of Revolution via authentic vessel ratios).
pub fn build_amphora() -> MeshData {
    let mut m = MeshData::new();
    let h = 1.28;
    let pts: [(f32, f32, f32); 14] = [
        (0.16, 0.00, 0.45),
        (0.19, 0.05, 0.55),
        (0.13, 0.11, -0.35),
        (0.17, 0.24, 0.05),
        (0.31, 0.48, 0.15),
        (0.39, 0.68, 0.30),
        (0.37, 0.82, 0.35),
        (0.24, 0.94, -0.25),
        (0.14, 1.02, -0.35),
        (0.14, 1.15, 0.05),
        (0.22, 1.23, 0.65),
        (0.24, 1.28, 0.75),
        (0.16, 1.26, 0.30),
        (0.11, 1.16, -0.40),
    ];
    let profile: Vec<(f32, f32, f32)> = pts.iter().map(|&(r, y, c)| (r, y * (h / 1.28), c)).collect();
    m.add_lathe(&profile, 32, Vec3::zero());
    m.recompute_normals();
    m
}

/// 8. Pentelic Solar Gnomon & Equinox Sundial Obelisk (Chapter I centerpiece).
pub fn build_solar_gnomon() -> MeshData {
    let mut m = MeshData::new();
    // Stepped circular sundial plinth with carved azimuth grooves
    let prof = [
        (1.65, 0.00, 0.35),
        (1.65, 0.18, 0.55),
        (1.42, 0.22, 0.35),
        (1.42, 0.34, 0.55),
        (0.85, 0.38, 0.25),
        (0.55, 0.48, 0.40),
        (0.28, 0.52, 0.35),
    ];
    m.add_lathe(&prof, 48, Vec3::zero());

    // Tapered sculptural marble/bronze gnomon blade angled to Delphi's latitude (~38.48° N)
    let base = (m.positions.len() / 3) as u32;
    let h = 2.65;
    let tilt = 0.62; // graceful solar slant
    let corners = [
        Vec3::new(-0.18, 0.48, -0.18),
        Vec3::new(0.18, 0.48, -0.18),
        Vec3::new(0.18, 0.48, 0.18),
        Vec3::new(-0.18, 0.48, 0.18),
        Vec3::new(-0.04 + tilt, 0.48 + h, -0.04),
        Vec3::new(0.04 + tilt, 0.48 + h, -0.04),
        Vec3::new(0.04 + tilt, 0.48 + h, 0.04),
        Vec3::new(-0.04 + tilt, 0.48 + h, 0.04),
    ];
    for (i, &p) in corners.iter().enumerate() {
        m.push_vertex(p, Vec3::new(0.0, 1.0, 0.0), (i % 2) as f32, (i / 4) as f32, if i >= 4 { 0.85 } else { 0.3 });
    }
    m.push_quad(base, base + 1, base + 5, base + 4);
    m.push_quad(base + 1, base + 2, base + 6, base + 5);
    m.push_quad(base + 2, base + 3, base + 7, base + 6);
    m.push_quad(base + 3, base, base + 4, base + 7);
    m.push_quad(base + 4, base + 5, base + 6, base + 7);

    m.recompute_normals();
    m
}
