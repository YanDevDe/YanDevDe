//! Cuts a ball out of the skyline with Crater, in the browser.
use crater::*;
use std::result::Result;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub struct Cutter {
    engine: Engine,
    part: Mesh,
    ball: Mesh,
    positions: Vec<f32>,
    from_ball: Vec<u8>,
}

#[wasm_bindgen]
impl Cutter {
    #[wasm_bindgen(constructor)]
    pub fn new(positions: &[f32], indices: &[u32], radius: f32) -> Result<Cutter, JsError> {
        let part = Mesh::new(
            positions.chunks_exact(3).map(|p| [p[0], p[1], p[2]]).collect(),
            indices.chunks_exact(3).map(|t| [t[0], t[1], t[2]]).collect(),
        )
        .map_err(|e| JsError::new(&e.to_string()))?;
        let ball = primitives::uv_sphere(radius, 48, 30).map_err(|e| JsError::new(&e.to_string()))?;
        Ok(Cutter { engine: Engine::default(), part, ball, positions: vec![], from_ball: vec![] })
    }

    /// Cuts with the ball at (x, y, z); returns the number of triangles left.
    pub fn cut(&mut self, x: f32, y: f32, z: f32) -> Result<usize, JsError> {
        let result = self
            .engine
            .boolean_instances(
                MeshInstance::new(&self.part),
                MeshInstance::translated(&self.ball, Vec3::new(x, y, z)),
                BooleanRequest { operation: BooleanOperation::Difference, ..Default::default() },
            )
            .map_err(|e| JsError::new(&e.to_string()))?;
        let vertices = result.mesh.vertices();
        self.positions.clear();
        for t in result.mesh.triangles() {
            for i in t {
                self.positions.extend_from_slice(&vertices[*i as usize]);
            }
        }
        self.from_ball.clear();
        if let Some(origin) = result.triangle_provenance.as_ref() {
            self.from_ball.extend(origin.iter().map(|o| (o.operand != BooleanOperand::A) as u8));
        }
        Ok(result.mesh.triangle_count())
    }

    /// Three corners per triangle.
    pub fn positions(&self) -> Vec<f32> {
        self.positions.clone()
    }

    /// 1 for every triangle that the ball left behind.
    #[wasm_bindgen(js_name = fromBall)]
    pub fn from_ball(&self) -> Vec<u8> {
        self.from_ball.clone()
    }
}
