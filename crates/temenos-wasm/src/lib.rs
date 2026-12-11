//! Zero-copy Rust WebAssembly FFI entry point.
mod geometry;
mod math;
mod physics;

use geometry::{
    build_amphora, build_antikythera_gear, build_delphic_tripod, build_doric_column,
    build_marble_wing, build_roof_petal, build_solar_gnomon, build_stylobate, MeshData,
};
use physics::{AntikytheraKinematics, ParticleSystem, WaterSim, PARTICLE_COUNT, WATER_RES};

pub struct Engine {
    meshes: Vec<MeshData>,
    antikythera: AntikytheraKinematics,
    particles: ParticleSystem,
    water: WaterSim,
    time: f32,
    state_out: [f32; 48],
}

static mut ENGINE: Option<Engine> = None;

fn engine() -> &'static Engine {
    unsafe { (*core::ptr::addr_of!(ENGINE)).as_ref().expect("Engine not initialized") }
}
fn engine_mut() -> &'static mut Engine {
    unsafe { (*core::ptr::addr_of_mut!(ENGINE)).as_mut().expect("Engine not initialized") }
}

#[no_mangle]
pub extern "C" fn init() -> u32 {
    let meshes = vec![
        build_doric_column(),
        build_stylobate(),
        build_roof_petal(),
        build_solar_gnomon(),
        build_delphic_tripod(),
        build_marble_wing(),
        build_amphora(),
        build_antikythera_gear(64, 1.48, 0.09),
        build_antikythera_gear(38, 0.88, 0.08),
        build_antikythera_gear(76, 1.88, 0.07),
        build_antikythera_gear(50, 1.15, 0.08),
        build_antikythera_gear(53, 1.24, 0.07),
        build_antikythera_gear(54, 1.28, 0.07),
    ];
    let n = meshes.len() as u32;
    unsafe {
        *core::ptr::addr_of_mut!(ENGINE) = Some(Engine {
            meshes,
            antikythera: AntikytheraKinematics::new(),
            particles: ParticleSystem::new(),
            water: WaterSim::new(),
            time: 0.0,
            state_out: [0.0; 48],
        });
    }
    n
}

#[no_mangle]
pub extern "C" fn step(
    dt: f32, target_s: f32, mouse_x: f32, mouse_y: f32,
    _free_orbit: u32, _orbit_yaw: f32, _orbit_pitch: f32, _orbit_dist: f32,
    resonate_held: u32, gear_speed: f32, _wind_strength: f32, _sun_override: f32,
) {
    let eng = engine_mut();
    let res = if resonate_held != 0 { 1.0 } else { 0.0 };
    eng.time += dt.clamp(0.001, 0.05);
    eng.antikythera.step(dt, gear_speed, res);
    eng.particles.step(dt, eng.time, target_s, res, mouse_x, mouse_y);
    eng.water.step();
    eng.state_out[34] = target_s;
    eng.state_out[35] = eng.time;
}

#[no_mangle] pub extern "C" fn inject_ripple(x: f32, z: f32, s: f32) { engine_mut().water.inject_ripple(x, z, s); }
#[no_mangle] pub extern "C" fn mesh_pos_ptr(id: usize) -> *const f32 { engine().meshes[id].positions.as_ptr() }
#[no_mangle] pub extern "C" fn mesh_pos_len(id: usize) -> usize { engine().meshes[id].positions.len() }
#[no_mangle] pub extern "C" fn mesh_norm_ptr(id: usize) -> *const f32 { engine().meshes[id].normals.as_ptr() }
#[no_mangle] pub extern "C" fn mesh_uv_ptr(id: usize) -> *const f32 { engine().meshes[id].uvs.as_ptr() }
#[no_mangle] pub extern "C" fn mesh_uv_len(id: usize) -> usize { engine().meshes[id].uvs.len() }
#[no_mangle] pub extern "C" fn mesh_curv_ptr(id: usize) -> *const f32 { engine().meshes[id].curvatures.as_ptr() }
#[no_mangle] pub extern "C" fn mesh_curv_len(id: usize) -> usize { engine().meshes[id].curvatures.len() }
#[no_mangle] pub extern "C" fn mesh_idx_ptr(id: usize) -> *const u32 { engine().meshes[id].indices.as_ptr() }
#[no_mangle] pub extern "C" fn mesh_idx_len(id: usize) -> usize { engine().meshes[id].indices.len() }
#[no_mangle] pub extern "C" fn particle_count() -> usize { PARTICLE_COUNT }
#[no_mangle] pub extern "C" fn particle_pos_ptr() -> *const f32 { engine().particles.positions.as_ptr() }
#[no_mangle] pub extern "C" fn particle_attr_ptr() -> *const f32 { engine().particles.attributes.as_ptr() }
#[no_mangle] pub extern "C" fn water_res() -> usize { WATER_RES }
#[no_mangle] pub extern "C" fn water_ptr() -> *const f32 { engine().water.current.as_ptr() }
#[no_mangle] pub extern "C" fn gear_angles_ptr() -> *const f32 { engine().antikythera.angles.as_ptr() }
#[no_mangle] pub extern "C" fn gear_tooth_ticks() -> u32 { engine().antikythera.tooth_ticks }
#[no_mangle] pub extern "C" fn state_ptr() -> *const f32 { engine().state_out.as_ptr() }
#[no_mangle] pub extern "C" fn state_len() -> usize { 48 }
