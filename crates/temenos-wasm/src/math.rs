//! Core 3D linear algebra, quaternion slerp, Catmull-Rom splines,
//! 3D procedural noise, curl noise, and critically damped springs.

use core::f32::consts::PI;

pub const TAU: f32 = 2.0 * PI;

#[derive(Clone, Copy, Debug, Default)]
pub struct Vec3 {
    pub x: f32,
    pub y: f32,
    pub z: f32,
}

impl Vec3 {
    #[inline]
    pub const fn new(x: f32, y: f32, z: f32) -> Self {
        Self { x, y, z }
    }
    #[inline]
    pub const fn zero() -> Self {
        Self { x: 0.0, y: 0.0, z: 0.0 }
    }
    #[inline]
    pub fn add(self, o: Self) -> Self {
        Self::new(self.x + o.x, self.y + o.y, self.z + o.z)
    }
    #[inline]
    pub fn sub(self, o: Self) -> Self {
        Self::new(self.x - o.x, self.y - o.y, self.z - o.z)
    }
    #[inline]
    pub fn scale(self, s: f32) -> Self {
        Self::new(self.x * s, self.y * s, self.z * s)
    }
    #[inline]
    pub fn dot(self, o: Self) -> f32 {
        self.x * o.x + self.y * o.y + self.z * o.z
    }
    #[inline]
    pub fn cross(self, o: Self) -> Self {
        Self::new(
            self.y * o.z - self.z * o.y,
            self.z * o.x - self.x * o.z,
            self.x * o.y - self.y * o.x,
        )
    }
    #[inline]
    pub fn len_sq(self) -> f32 {
        self.dot(self)
    }
    #[inline]
    pub fn len(self) -> f32 {
        self.len_sq().sqrt()
    }
    #[inline]
    pub fn normalize(self) -> Self {
        let l = self.len();
        if l > 1e-7 { self.scale(1.0 / l) } else { Self::new(0.0, 1.0, 0.0) }
    }
    #[inline]
    pub fn lerp(self, o: Self, t: f32) -> Self {
        Self::new(self.x + (o.x - self.x) * t, self.y + (o.y - self.y) * t, self.z + (o.z - self.z) * t)
    }
}

#[inline]
pub fn clamp(x: f32, lo: f32, hi: f32) -> f32 {
    if x < lo { lo } else if x > hi { hi } else { x }
}
#[inline]
pub fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
#[inline]
pub fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
#[inline]
pub fn damp(current: f32, target: f32, lambda: f32, dt: f32) -> f32 {
    lerp(current, target, 1.0 - (-lambda * dt).exp())
}
#[inline]
pub fn damp_vec3(current: Vec3, target: Vec3, lambda: f32, dt: f32) -> Vec3 {
    current.lerp(target, 1.0 - (-lambda * dt).exp())
}

pub fn catmull_rom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: f32) -> Vec3 {
    let t2 = t * t;
    let t3 = t2 * t;
    let x = 0.5 * ((2.0 * p1.x) + (-p0.x + p2.x) * t + (2.0 * p0.x - 5.0 * p1.x + 4.0 * p2.x - p3.x) * t2 + (-p0.x + 3.0 * p1.x - 3.0 * p2.x + p3.x) * t3);
    let y = 0.5 * ((2.0 * p1.y) + (-p0.y + p2.y) * t + (2.0 * p0.y - 5.0 * p1.y + 4.0 * p2.y - p3.y) * t2 + (-p0.y + 3.0 * p1.y - 3.0 * p2.y + p3.y) * t3);
    let z = 0.5 * ((2.0 * p1.z) + (-p0.z + p2.z) * t + (2.0 * p0.z - 5.0 * p1.z + 4.0 * p2.z - p3.z) * t2 + (-p0.z + 3.0 * p1.z - 3.0 * p2.z + p3.z) * t3);
    Vec3::new(x, y, z)
}

#[inline]
pub fn hash3(ix: i32, iy: i32, iz: i32) -> f32 {
    let mut n = ix.wrapping_mul(374761393).wrapping_add(iy.wrapping_mul(668265263)).wrapping_add(iz.wrapping_mul(2147483647));
    n = (n ^ (n >> 13)).wrapping_mul(1274126177);
    let u = (n ^ (n >> 16)) as u32;
    (u & 0x00FF_FFFF) as f32 / 16777215.0
}

pub fn noise3(p: Vec3) -> f32 {
    let ix = p.x.floor() as i32;
    let iy = p.y.floor() as i32;
    let iz = p.z.floor() as i32;
    let fx = p.x - ix as f32;
    let fy = p.y - iy as f32;
    let fz = p.z - iz as f32;
    let ux = fx * fx * (3.0 - 2.0 * fx);
    let uy = fy * fy * (3.0 - 2.0 * fy);
    let uz = fz * fz * (3.0 - 2.0 * fz);

    let x00 = lerp(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), ux);
    let x10 = lerp(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), ux);
    let x01 = lerp(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), ux);
    let x11 = lerp(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), ux);
    lerp(lerp(x00, x10, uy), lerp(x01, x11, uy), uz) * 2.0 - 1.0
}

pub fn fbm3(mut p: Vec3) -> f32 {
    let mut sum = 0.0;
    let mut amp = 0.55;
    for _ in 0..3 {
        sum += amp * noise3(p);
        p = Vec3::new(p.x * 2.03 + 13.1, p.y * 2.03 + 7.7, p.z * 2.03 + 5.3);
        amp *= 0.5;
    }
    sum
}

pub fn curl_noise(p: Vec3, t: f32) -> Vec3 {
    let e = 0.08;
    let tp = Vec3::new(p.x, p.y - t * 0.14, p.z + t * 0.07);
    let psi_x = |q: Vec3| noise3(q);
    let psi_y = |q: Vec3| noise3(q.add(Vec3::new(31.4, 17.2, 47.8)));
    let psi_z = |q: Vec3| noise3(q.add(Vec3::new(71.1, 53.9, 19.6)));

    let dpsi_z_dy = (psi_z(tp.add(Vec3::new(0.0, e, 0.0))) - psi_z(tp.sub(Vec3::new(0.0, e, 0.0)))) / (2.0 * e);
    let dpsi_y_dz = (psi_y(tp.add(Vec3::new(0.0, 0.0, e))) - psi_y(tp.sub(Vec3::new(0.0, 0.0, e)))) / (2.0 * e);
    let dpsi_x_dz = (psi_x(tp.add(Vec3::new(0.0, 0.0, e))) - psi_x(tp.sub(Vec3::new(0.0, 0.0, e)))) / (2.0 * e);
    let dpsi_z_dx = (psi_z(tp.add(Vec3::new(e, 0.0, 0.0))) - psi_z(tp.sub(Vec3::new(e, 0.0, 0.0)))) / (2.0 * e);
    let dpsi_y_dx = (psi_y(tp.add(Vec3::new(e, 0.0, 0.0))) - psi_y(tp.sub(Vec3::new(e, 0.0, 0.0)))) / (2.0 * e);
    let dpsi_x_dy = (psi_x(tp.add(Vec3::new(0.0, e, 0.0))) - psi_x(tp.sub(Vec3::new(0.0, e, 0.0)))) / (2.0 * e);
    Vec3::new(dpsi_z_dy - dpsi_y_dz, dpsi_x_dz - dpsi_z_dx, dpsi_y_dx - dpsi_x_dy)
}
