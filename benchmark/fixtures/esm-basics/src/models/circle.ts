import { Shape } from './shape';
import type { Point } from './shape';
import { mul } from '~/math';

export class Circle extends Shape {
  constructor(public center: Point, public radius: number) {
    super();
  }

  area(): number {
    return 3.14159 * mul(this.radius, this.radius);
  }

  static unit(): Circle {
    return new Circle({ x: 0, y: 0 }, 1);
  }
}
