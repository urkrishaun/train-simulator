// Drive and brake dynamics. Controls still set the same lever: -5 (emergency) to 4
function makeDynamics() {
  let power = 0, brake = 0;
  // move smoothly towards a target, never faster than `rate` notches per second
  const approach = (v, target, rate, dt) =>
    v + Math.max(-rate * dt, Math.min(rate * dt, (target - v) * Math.min(1, dt * 4)));
  const drag = v => 0.02 + 0.0004 * v * v; // rolling and air resistance
  return {
    reset() { power = brake = 0; },
    accel(lever, speed, mass, dt) {
      const emergency = lever === -5;
      const wantPower = Math.max(0, lever), wantBrake = emergency ? 5.7 : Math.max(0, -lever);
      // traction is cut much faster than it builds up; brake cylinders take time to fill
      power = approach(power, wantPower, wantPower > power ? 0.9 : 3, dt);
      brake = approach(brake, wantBrake, emergency ? 5 : wantBrake > brake ? 1.3 : 1.8, dt);
      // limited by engine power at speed and by wheel grip when starting
      const traction = Math.min(power * 30, 1800 / Math.max(speed, 1), 1.1 * mass);
      return (traction - brake * 42) / mass - (speed > 0 ? drag(speed) : 0);
    },
    stopping(lever, speed, mass) {
      const notch = lever === -5 ? 5.7 : lever < 0 ? -lever : 2;
      const decel = notch * 42 / mass + drag(speed * 0.6);
      const delay = Math.max(0, notch - brake) / (lever === -5 ? 5 : 1.3);
      return speed > 0.1 ? speed * delay * 0.6 + speed * speed / (2 * decel) : 0;
    }
  };
}
