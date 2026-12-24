// The Unitree Go2's measures in meters, from the middle of its trunk: x to the rear, y down.

// from go2_description
export const BODY_L = 0.3762;
export const BODY_W = 0.0935;
export const HIP_X = 0.1934;
export const LEG_Y = 0.0465 + 0.0955; // out from the spine to the hip joint, then to the thigh joint
export const THIGH = 0.213;
export const CALF = 0.213;
// how far each is ahead of the trunk's middle and above the thigh joints
export const CAMERA = [0.327, 0.043];
export const LIDAR = [0.289, -0.047];
export const IMU = [-0.026, 0.042];

// the sketch's own
export const BODY_H = 0.095;
export const NOSE = 0.335;
export const HIP_DROP = 0.03; // from a hip joint down to its thigh joint
export const FOOT_R = 0.021;

// standing, the thigh leans 0.8 rad back and the calf 1.5 rad forward of it
export const KNEE_X = THIGH * Math.sin(0.8);
export const STAND_X = KNEE_X + CALF * Math.sin(0.8 - 1.5);
export const STAND_Y = THIGH * Math.cos(0.8) + CALF * Math.cos(0.8 - 1.5);
export const GROUND_Y = HIP_DROP + STAND_Y + FOOT_R;
