// V3 10-Second Kinetic Choreography (ZUP -> SWOOSH -> CLICK -> ZAP -> CURVE -> SNAP -> NEXT)
window.buildShowcaseTimeline = function buildShowcaseTimeline() {
  const tl = gsap.timeline({ paused: true });
  const cam = window.createKineticCamera("#camera-rig");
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

  gsap.set("#cursor", { left: stageRect.width * 0.42, top: stageRect.height * 0.62, opacity: 0, scale: 0.9 });

  // 0.0 - 0.5s: Immediate oblique product reveal
  tl.fromTo(
    "#camera-rig",
    { opacity: 0, rotationY: -15, rotationX: 8, rotationZ: -1.5, scale: 0.92, y: 30 },
    { opacity: 1, rotationY: -10, rotationX: 5, rotationZ: 0, scale: 1.02, y: 0, duration: 0.48, ease: "power4.out" },
    0,
  )
    .to("#scrubber-fill", { width: "45%", duration: 1.8, ease: "none" }, 0.1)

  // 0.5 - 1.5s: ZUP + SWOOSH — Curved approach toward top-right Download pill
    .add(cam.swoosh(tl, 0.45, { x: -250, y: 155, scale: 1.4, ry: 12, rx: -5, rz: 1.6, duration: 0.95 }))
    .to("#cursor", { opacity: 1, scale: 1, duration: 0.15 }, 0.55)
    .to("#cursor", { left: btnPos.left - 35, top: btnPos.top + 28, duration: 0.45, ease: "power2.in" }, 0.6)
    .to("#cursor", { left: btnPos.left, top: btnPos.top, duration: 0.4, ease: "power3.out" }, 1.05)

  // 1.5 - 2.3s: CLICK + ZAP — Button compression, camera whip-snap, configurator springs in
    .to("#yt-btn", { scale: 0.9, duration: 0.07, yoyo: true, repeat: 1, ease: "power2.inOut" }, 1.48)
    .add(cam.zap(tl, 1.52, { x: 0, y: 0, scale: 1.03, ry: -3, rx: 2, rz: -0.8, duration: 0.25 }))
    .add(cam.snap(tl, 1.77, { x: 0, y: 0, scale: 1.0, ry: 0, rx: 0, rz: 0, duration: 0.35 }))
    .to("#player-scene", { opacity: 0.15, scale: 0.94, filter: "blur(5px)", duration: 0.32, ease: "power2.out" }, 1.55)
    .fromTo(
      "#dialog-card",
      { opacity: 0, y: 52, scale: 0.9, rotationX: -10 },
      { opacity: 1, y: 0, scale: 1, rotationX: 0, duration: 0.38, ease: "back.out(1.4)" },
      1.6,
    )

  // 2.3 - 3.4s: SWOOSH — Curved macro sweep toward 1080p · 60fps · MP4
    .add(cam.swoosh(tl, 2.25, { x: 0, y: 35, scale: 1.26, ry: -8, rx: 4, rz: -1.2, duration: 0.65 }))
    .to("#cursor", { left: q1080Pos.left + 28, top: q1080Pos.top - 18, duration: 0.35, ease: "power2.in" }, 2.3)
    .to("#cursor", { left: q1080Pos.left, top: q1080Pos.top, duration: 0.35, ease: "power3.out" }, 2.65)

  // 3.4 - 4.2s: ZAP — Quality selection impact
    .to("#q-1080", { scale: 0.97, duration: 0.07, yoyo: true, repeat: 1 }, 3.1)
    .to("#q-1080", { borderColor: "#ff1e42", backgroundColor: "#1b1216", duration: 0.16 }, 3.15)
    .add(cam.zap(tl, 3.12, { x: 0, y: 20, scale: 1.29, ry: -5, rx: 2, rz: 0, duration: 0.22 }))

  // 4.2 - 5.3s: SWOOSH — Continuous sweep down to Download CTA
    .add(cam.swoosh(tl, 3.65, { x: 0, y: -115, scale: 1.3, ry: 6, rx: -4, rz: 1.0, duration: 0.65 }))
    .to("#cursor", { left: ctaPos.left - 24, top: ctaPos.top - 14, duration: 0.32, ease: "power2.in" }, 3.7)
    .to("#cursor", { left: ctaPos.left, top: ctaPos.top, duration: 0.32, ease: "power3.out" }, 4.02)

  // 5.3 - 6.2s: CLICK + ZAP — Confirmation click & execution impulse
    .to("#dl-cta", { scale: 0.94, duration: 0.07, yoyo: true, repeat: 1 }, 4.5)
    .add(cam.zap(tl, 4.54, { x: 0, y: -60, scale: 1.18, ry: 0, rx: 0, rz: 0, duration: 0.28 }))
    .to("#cursor", { opacity: 0, scale: 0.85, duration: 0.18 }, 4.75)

  // 6.2 - 7.8s: Condensed progress + SNAP completion
    .to("#prog-wrap", { opacity: 1, duration: 0.18 }, 4.85)
    .to("#prog-fill", { width: "100%", duration: 1.4, ease: "power2.inOut" }, 4.95)
    .add(cam.snap(tl, 6.35, { x: 0, y: -30, scale: 1.1, ry: 0, rx: 0, rz: 0, duration: 0.35 }))
    .fromTo("#status-row", { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.3, ease: "power2.out" }, 6.45)

  // 7.8 - 10.0s: Completion payoff & seamless loop-ready closing lockup
    .add(cam.swoosh(tl, 7.75, { x: 0, y: 0, scale: 0.92, ry: -14, rx: 8, rz: -1.2, duration: 0.65 }))
    .to("#camera-rig", { opacity: 0, duration: 0.35, ease: "power2.in" }, 8.05)
    .fromTo("#closing-layer", { opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1, duration: 0.45, ease: "power4.out" }, 8.35);

  return tl;
};
