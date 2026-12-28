// 3D Kinetic Camera Rig for HyperFrames + GSAP
window.createCameraRig = function createCameraRig(selector) {
  const el = document.querySelector(selector);
  gsap.set(el, {
    transformStyle: "preserve-3d",
    transformOrigin: "50% 50%",
    x: 0,
    y: 0,
    z: 0,
    rotationX: 0,
    rotationY: 0,
    rotationZ: 0,
    scale: 1,
  });

  return {
    el,
    moveTo(tl, at, opts) {
      return tl.to(
        el,
        {
          x: opts.x ?? 0,
          y: opts.y ?? 0,
          z: opts.z ?? 0,
          rotationX: opts.rx ?? 0,
          rotationY: opts.ry ?? 0,
          rotationZ: opts.rz ?? 0,
          scale: opts.scale ?? 1,
          duration: opts.duration ?? 0.6,
          ease: opts.ease ?? "power3.inOut",
        },
        at,
      );
    },
  };
};
