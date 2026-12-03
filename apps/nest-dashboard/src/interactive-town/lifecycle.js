export function disposeTownGraphics(scene, composer, renderer) {
  const geometries = new Set(), materials = new Set(), textures = new Set();
  scene.traverse((object) => {
    if (object.geometry) geometries.add(object.geometry);
    const entries = Array.isArray(object.material) ? object.material : [object.material];
    entries.filter(Boolean).forEach((material) => materials.add(material));
    object.shadow?.dispose();
  });
  materials.forEach((material) => {
    Object.values(material).forEach((value) => {
      if (value?.isTexture) textures.add(value);
    });
  });
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  composer.passes.forEach((pass) => pass.dispose?.());
  composer.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
}
