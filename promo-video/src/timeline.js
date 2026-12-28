// 7-Shot, 16-Second (60 FPS) Kinetic Choreography
window.buildShowcaseTimeline = function buildShowcaseTimeline() {
  const tl = gsap.timeline({ paused: true });
  const cam = window.createCameraRig("#camera-rig");
  const stageRect = document.querySelector("#browser-frame").getBoundingClientRect();

  const centerOf = (sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return {
      left: r.left - stageRect.left + r.width / 2,
      top: r.top - stageRect.top + r.height / 2,
    };
  };

  const btnPos = centerOf("#yt-btn");
  const q1080Pos = centerOf("#q-1080");
  const ctaPos = centerOf("#dl-cta");

  gsap.set("#cursor", { left: stageRect.width * 0.45, top: stageRect.height * 0.58, opacity: 0 });

  // Shot 01 (0.0 - 0.9s): Immediate 3D oblique reveal
  tl.fromTo(
    "#camera-rig",
    { opacity: 0, rotationY: -16, rotationX: 9, rotationZ: -1.5, scale: 0.92, y: 40 },
    { opacity: 1, rotationY: -12, rotationX: 6, rotationZ: 0, scale: 1.02, y: 0, duration: 0.85, ease: "power4.out" },
    0,
  )
    .to("#scrubber-fill", { width: "42%", duration: 3.2, ease: "none" }, 0.2)

  // Shot 02 (0.9 - 3.3s): Dolly in & pan toward top-right Download pill
    .add(cam.moveTo(tl, 0.9, { x: -240, y: 150, scale: 1.38, ry: 11, rx: -5, rz: 1.2, duration: 1.5, ease: "power3.inOut" }))
    .to("#cursor", { opacity: 1, duration: 0.2 }, 1.6)
    .to("#cursor", { left: btnPos.left, top: btnPos.top, duration: 1.15, ease: "power3.inOut" }, 1.75)

  // Shot 03 (3.3 - 5.8s): Click & Snap — button compresses, camera whips to center, dialog springs in
    .to("#yt-btn", { scale: 0.91, duration: 0.09, yoyo: true, repeat: 1, ease: "power2.inOut" }, 3.3)
    .add(cam.moveTo(tl, 3.4, { x: 0, y: 0, scale: 1.0, ry: 0, rx: 0, rz: 0, duration: 0.55, ease: "expo.out" }))
    .to("#player-scene", { opacity: 0.16, scale: 0.95, filter: "blur(4px)", duration: 0.45, ease: "power2.out" }, 3.45)
    .fromTo(
      "#dialog-card",
      { opacity: 0, y: 48, scale: 0.92, rotationX: -8 },
      { opacity: 1, y: 0, scale: 1, rotationX: 0, duration: 0.55, ease: "back.out(1.3)" },
      3.55,
    )

  // Shot 04 (5.8 - 9.7s): Configuration Choreography (Macro Shot on Quality List)
    .add(cam.moveTo(tl, 5.8, { x: 0, y: 30, scale: 1.24, ry: -7, rx: 4, rz: -1, duration: 0.75, ease: "power3.inOut" }))
    .to("#cursor", { left: q1080Pos.left, top: q1080Pos.top, duration: 0.85, ease: "power3.inOut" }, 6.3)
    .to("#q-1080", { scale: 0.975, duration: 0.08, yoyo: true, repeat: 1 }, 7.35)
    .to("#q-1080", { borderColor: "#ff1e42", backgroundColor: "#1b1216", duration: 0.22 }, 7.45)

  // Shot 05 (9.7 - 12.9s): Download Execution — Pan down to Destination & Download CTA
    .add(cam.moveTo(tl, 9.7, { x: 0, y: -110, scale: 1.28, ry: 5, rx: -3, rz: 0.8, duration: 0.65, ease: "power3.inOut" }))
    .to("#cursor", { left: ctaPos.left, top: ctaPos.top, duration: 0.8, ease: "power3.inOut" }, 10.1)
    .to("#dl-cta", { scale: 0.95, duration: 0.09, yoyo: true, repeat: 1 }, 11.1)
    .to("#cursor", { opacity: 0, duration: 0.2 }, 11.4)
    .to("#prog-wrap", { opacity: 1, duration: 0.25 }, 11.45)
    .to("#prog-fill", { width: "100%", duration: 1.35, ease: "power2.inOut" }, 11.6)

  // Shot 06 (12.9 - 14.5s): Completion Payoff — Camera levels, Saved in Ctrl+J locks in
    .add(cam.moveTo(tl, 12.9, { x: 0, y: -40, scale: 1.12, ry: 0, rx: 0, rz: 0, duration: 0.45, ease: "power3.out" }))
    .fromTo("#status-row", { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.35, ease: "power2.out" }, 13.0)

  // Shot 07 (14.5 - 16.0s): Closing & Loop — Oblique dolly-out + clean identity lockup
    .add(cam.moveTo(tl, 14.5, { x: 0, y: 0, scale: 0.92, ry: -14, rx: 8, rz: -1, duration: 0.7, ease: "power3.in" }))
    .to("#camera-rig", { opacity: 0, duration: 0.45, ease: "power2.in" }, 14.75)
    .fromTo("#closing-layer", { opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1, duration: 0.5, ease: "power4.out" }, 14.95);

  return tl;
};
