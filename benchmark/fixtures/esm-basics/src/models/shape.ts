export interface Point {
  x: number;
  y: number;
}

export class Shape {
  area(): number {
    return 0;
  }

  describe(): string {
    return `shape with area ${this.area()}`;
  }
}
