//! Real-time 60 FPS Rust physics & Antikythera kinematics.
use crate::math::{clamp, curl_noise, hash3, lerp, smoothstep, Vec3, TAU};

pub const PARTICLE_COUNT: usize = 3200;
pub const WATER_RES: usize = 48;

pub struct AntikytheraKinematics {
    pub solar_angle: f32,
    pub angles: [f32; 8],
    pub tooth_ticks: u32,
    last_tooth_idx: i32,
}

impl AntikytheraKinematics {
    pub fn new() -> Self {
        Self { solar_angle: 0.0, angles: [0.0; 8], tooth_ticks: 0, last_tooth_idx: 0 }
    }
    pub fn step(&mut self, dt: f32, speed_mult: f32, resonate: f32) {
        self.solar_angle += (0.22 + resonate * 1.45) * speed_mult * dt;
        let phi = self.solar_angle;
        let d2_sidereal = phi * (254.0 / 19.0);
        let a_in = d2_sidereal * 0.25;
        let e3_anomaly = a_in.sin().atan2(a_in.cos() + 0.095) * 4.0;
        self.angles = [
            phi,
            -phi * (64.0 / 38.0),
            d2_sidereal,
            e3_anomaly,
            -phi * (5.0 / 19.0),
            -(4.0 / 223.0) * (235.0 / 19.0) * phi * 3.0,
            phi * 0.37,
            phi * 0.53,
        ];
        let idx = ((phi / TAU) * 64.0).floor() as i32;
        if idx != self.last_tooth_idx {
            self.tooth_ticks = self.tooth_ticks.wrapping_add(1);
            self.last_tooth_idx = idx;
        }
    }
}

pub struct ParticleSystem {
    pub positions: Vec<f32>,
    pub attributes: Vec<f32>,
    velocities: Vec<f32>,
}

impl ParticleSystem {
    pub fn new() -> Self {
        let mut positions = Vec::with_capacity(PARTICLE_COUNT * 3);
        let mut attributes = Vec::with_capacity(PARTICLE_COUNT * 2);
        let velocities = vec![0.0; PARTICLE_COUNT * 3];
        for i in 0..PARTICLE_COUNT {
            let id = i as i32;
            let r = 0.5 + 10.5 * hash3(id, 1, 7).sqrt();
            let th = hash3(id, 2, 13) * TAU;
            let y = -2.0 + hash3(id, 3, 29) * 10.5;
            positions.extend_from_slice(&[r * th.cos(), y, r * th.sin()]);
            attributes.extend_from_slice(&[0.45 + 1.35 * hash3(id, 4, 41), hash3(id, 5, 59)]);
        }
        Self { positions, attributes, velocities }
    }
    pub fn step(&mut self, dt: f32, time: f32, state_s: f32, resonate: f32, mouse_x: f32, mouse_y: f32) {
        let dt_c = clamp(dt, 0.001, 0.04);
        let orrery_w = 1.0 - clamp((state_s - 2.0).abs(), 0.0, 1.0);
        let wings_w = 1.0 - clamp((state_s - 3.0).abs(), 0.0, 1.0);
        let styx_w = smoothstep(3.2, 4.0, state_s);
        let swirl_base = 0.16 + orrery_w * 0.42 + wings_w * 0.35 + resonate * 1.55;
        let lift_base = 0.08 + wings_w * 0.24 + styx_w * 0.18 + resonate * 0.35;

        for i in 0..PARTICLE_COUNT {
            let k = i * 3;
            let mut p = Vec3::new(self.positions[k], self.positions[k + 1], self.positions[k + 2]);
            let mut v = Vec3::new(self.velocities[k], self.velocities[k + 1], self.velocities[k + 2]);
            let c = curl_noise(p.scale(0.28), time);
            let r_xz = (p.x * p.x + p.z * p.z).sqrt().max(0.25);
            let tang = Vec3::new(-p.z / r_xz, 0.0, p.x / r_xz);
            let pull = (orrery_w * 0.25 + resonate * 1.35) / (1.0 + 0.08 * r_xz * r_xz);
            let target_r = lerp(3.8, 2.35, resonate);
            let radial = Vec3::new(p.x / r_xz, 0.0, p.z / r_xz).scale((target_r - r_xz) * pull);
            let breeze = Vec3::new(mouse_x * 0.28, mouse_y * 0.15, -mouse_x * 0.15);

            let acc = c.scale(0.45 + wings_w * 0.55).add(tang.scale(swirl_base)).add(radial).add(breeze).add(Vec3::new(0.0, lift_base, 0.0));
            v = v.scale(0.92).add(acc.scale(dt_c));
            p = p.add(v.scale(dt_c));

            if p.y > 9.5 || p.y < -3.0 || (p.x * p.x + p.z * p.z).sqrt() > 12.5 {
                let id = i as i32;
                let seed = (time * 17.0) as i32;
                let rn = 0.8 + 9.6 * hash3(id, seed, 5).sqrt();
                let th = hash3(id, seed, 11) * TAU;
                p = Vec3::new(rn * th.cos(), -2.0, rn * th.sin());
                v = Vec3::zero();
            }
            self.positions[k] = p.x; self.positions[k + 1] = p.y; self.positions[k + 2] = p.z;
            self.velocities[k] = v.x; self.velocities[k + 1] = v.y; self.velocities[k + 2] = v.z;
        }
    }
}

pub struct WaterSim {
    pub current: Vec<f32>,
    prev: Vec<f32>,
    next: Vec<f32>,
}
impl WaterSim {
    pub fn new() -> Self {
        let n = WATER_RES * WATER_RES;
        Self { current: vec![0.0; n], prev: vec![0.0; n], next: vec![0.0; n] }
    }
    pub fn inject_ripple(&mut self, world_x: f32, world_z: f32, strength: f32) {
        let gx = ((world_x / 7.35) * 0.5 + 0.5) * (WATER_RES - 1) as f32;
        let gz = ((world_z / 7.35) * 0.5 + 0.5) * (WATER_RES - 1) as f32;
        let (ix, iz) = (gx.round() as i32, gz.round() as i32);
        if ix > 1 && ix < (WATER_RES as i32 - 2) && iz > 1 && iz < (WATER_RES as i32 - 2) {
            let idx = iz as usize * WATER_RES + ix as usize;
            self.current[idx] = clamp(self.current[idx] + strength, -0.35, 0.35);
        }
    }
    pub fn step(&mut self) {
        for z in 1..(WATER_RES - 1) {
            let row = z * WATER_RES;
            for x in 1..(WATER_RES - 1) {
                let idx = row + x;
                let lap = self.current[idx - 1] + self.current[idx + 1] + self.current[idx - WATER_RES] + self.current[idx + WATER_RES] - 4.0 * self.current[idx];
                self.next[idx] = clamp((2.0 * self.current[idx] - self.prev[idx] + 0.22 * lap) * 0.986, -0.35, 0.35);
            }
        }
        core::mem::swap(&mut self.prev, &mut self.current);
        core::mem::swap(&mut self.current, &mut self.next);
    }
}
