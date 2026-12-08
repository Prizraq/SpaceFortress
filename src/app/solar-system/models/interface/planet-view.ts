import type { Container, Graphics, Text } from 'pixi.js';
import type { Planet } from '../../../shared/models/interface/planet';

export interface PlanetView {
  data: Planet;
  container: Container;
  label: Text;
  reticle: Graphics;
  orbitRadius: number;
  angle: number;
}
