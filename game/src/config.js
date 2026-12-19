// Sunset Courier: Ring Run - every tuning number in one place, so the flight
// model, the world builder and the renderer agree about the course.

export const COURSE = {
  rings: 12,            // target rings to thread before the landing strip opens
  ringSpacing: 620,     // metres between rings along the course
  firstRingAt: 900,     // metres from the start of the takeoff roll
  ringRadius: 26,       // metres; fly inside this of the ring centre to score
  courseHalfWidth: 260, // metres of lateral room either side of the centreline
  ceiling: 420,         // metres; soft ceiling, the nose eases level above it
  runwayLength: 520,    // metres of strip at takeoff and at landing
  landingAt: 900 + 12 * 620 + 700, // where the far strip begins
};

export const PLANE = {
  maxSpeed: 92,         // m/s at full throttle, level
  stallSpeed: 26,       // m/s; below this in the air the wing lets go
  rotateSpeed: 34,      // m/s; pull up past this to leave the runway
  climbRate: 26,        // m/s of vertical speed at full pitch
  bankRate: 1.9,        // rad/s the bank rolls toward the stick
  maxBank: 0.95,        // rad of bank at full stick
  turnRate: 0.55,       // rad/s of heading change at full bank
  hull: 3,              // storm hits the airframe takes
};

export const SCORE = {
  ring: 500,
  ringCentreBonus: 500, // scaled by how close to dead centre you pass
  star: 150,
  nearMiss: 120,        // skimming a storm cloud without touching it
  landing: 1500,
  gentleLanding: 1000,  // extra for a soft touchdown at low speed
  timeBonusPerSecond: 12,
  parSeconds: 150,
};

export const COLOURS = {
  skyTop: '#2b1b4e',
  skyMid: '#7a2e63',
  skyLow: '#e86a4a',
  horizon: '#ffb36b',
  sun: '#ffd98a',
  seaFar: '#54386e',
  seaNear: '#2a4470',
  sand: '#e8b478',
  grassFar: '#5d7a4a',
  grassNear: '#2e5d3a',
  rock: '#6b5a72',
  runway: '#33313d',
  runwayEdge: '#ffd98a',
  ring: '#ffd23e',
  ringNext: '#7dffce',
  storm: '#3a3350',
  hudInk: '#fff4e0',
  hudDim: 'rgba(255,244,224,0.62)',
  panel: 'rgba(16,12,34,0.82)',
  panelEdge: 'rgba(255,217,138,0.55)',
  good: '#7dffce',
  warn: '#ffb36b',
  bad: '#ff6b6b',
};
