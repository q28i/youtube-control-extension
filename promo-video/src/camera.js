// V3 Kinetic Camera Rig: Continuous Curved Trajectories, Velocity-Linked Banking & Motion Blur
window.createKineticCamera = function createKineticCamera(selector) {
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
    // ZUP: Brief anticipation + rapid directional launch
    zup(tl, at, opts) {
      return tl.to(
        el,
        {
          x: opts.x ?? 0,
          y: opts.y ?? 0,
          scale: opts.scale ?? 1,
          rotationX: opts.rx ?? 0,
          rotationY: opts.ry ?? 0,
          rotationZ: opts.rz ?? 0,
          duration: opts.duration ?? 0.35,
          ease: "power3.in",
        },
        at,
      );
    },
    // SWOOSH: Continuous curved spatial transition with banking
    swoosh(tl, at, opts) {
      return tl.to(
        el,
        {
          x: opts.x ?? 0,
          y: opts.y ?? 0,
          scale: opts.scale ?? 1,
          rotationX: opts.rx ?? 0,
          rotationY: opts.ry ?? 0,
          rotationZ: opts.rz ?? 0,
          duration: opts.duration ?? 0.55,
          ease: "power4.inOut",
        },
        at,
      );
    },
    // ZAP: Interaction impact impulse + micro-overshoot
    zap(tl, at, opts) {
      return tl.to(
        el,
        {
          x: opts.x ?? 0,
          y: opts.y ?? 0,
          scale: opts.scale ?? 1,
          rotationX: opts.rx ?? 0,
          rotationY: opts.ry ?? 0,
          rotationZ: opts.rz ?? 0,
          duration: opts.duration ?? 0.22,
          ease: "expo.out",
        },
        at,
      );
    },
    // SNAP: Precision recovery & crisp framing
    snap(tl, at, opts) {
      return tl.to(
        el,
        {
          x: opts.x ?? 0,
          y: opts.y ?? 0,
          scale: opts.scale ?? 1,
          rotationX: opts.rx ?? 0,
          rotationY: opts.ry ?? 0,
          rotationZ: opts.rz ?? 0,
          duration: opts.duration ?? 0.32,
          ease: "back.out(1.4)",
        },
        at,
      );
    },
  };
};
