import Phaser from "phaser";

type PlayColor = "red" | "blue" | "green" | "yellow" | "violet";
type BubbleColor = PlayColor | "wild";
type GameState = "menu" | "playing" | "paused" | "result";

type GridBubble = {
  color: BubbleColor;
  row: number;
  col: number;
  image: Phaser.GameObjects.Image;
};

type FlyingBubble = {
  color: BubbleColor;
  image: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
};

const WIDTH = 480;
const HEIGHT = 720;
const RADIUS = 18;
const DIAMETER = RADIUS * 2;
const BUBBLE_SIZE = DIAMETER + 4;
const BUBBLE_TEXTURE_SCALE = 4;
const BUBBLE_BASE_SCALE = 1 / BUBBLE_TEXTURE_SCALE;
const TEXT_RESOLUTION = 3;
const ROW_GAP = Math.sqrt(3) * RADIUS;
const COLS = 11;
const MAX_ROWS = 15;
const GRID_TOP = 86;
const GRID_LEFT = (WIDTH - (COLS * DIAMETER + RADIUS)) / 2;
const SHOOTER_X = WIDTH / 2;
const SHOOTER_Y = 655;
const DANGER_Y = 604;
const WILD_BUBBLE_CHANCE = 0.04;
const PLAY_COLORS: PlayColor[] = ["red", "blue", "green", "yellow", "violet"];
const COLOR_HEX: Record<PlayColor, number> = {
  red: 0xf65d68,
  blue: 0x4aa3ff,
  green: 0x33c17b,
  yellow: 0xffcf4a,
  violet: 0x9b6dff
};

export class GameScene extends Phaser.Scene {
  private grid = new Map<string, GridBubble>();
  private flying: FlyingBubble | null = null;
  private currentColor: BubbleColor = "red";
  private nextColor: BubbleColor = "blue";
  private aimAngle = -Math.PI / 2;
  private aimDots: Phaser.GameObjects.Arc[] = [];
  private shooter!: Phaser.GameObjects.Container;
  private currentPreview!: Phaser.GameObjects.Image;
  private nextPreview!: Phaser.GameObjects.Image;
  private scoreText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private menuOverlay!: Phaser.GameObjects.Container;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private resultOverlay!: Phaser.GameObjects.Container;
  private resultTitle!: Phaser.GameObjects.Text;
  private resultStats!: Phaser.GameObjects.Text;
  private score = 0;
  private combo = 0;
  private bestCombo = 0;
  private shots = 0;
  private hasPointerAim = false;
  private state: GameState = "menu";
  private isResolving = false;

  constructor() {
    super("GameScene");
  }

  create() {
    this.createTextures();
    this.createBackdrop();
    this.createHud();
    this.createShooter();
    this.createAimDots();
    this.createMenuOverlay();
    this.createPauseOverlay();
    this.createResultOverlay();
    this.resetGame(false);
    this.showMenu();
    this.input.on("pointermove", this.handleAim, this);
    this.input.on("pointerdown", this.handleAim, this);
    this.input.on("pointerup", this.shoot, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeCamera, this);
    });
    this.resizeCamera();
  }

  update(_: number, delta: number) {
    if (this.state === "playing" && !this.isResolving && this.hasPointerAim) {
      this.syncAimToPointer(this.input.activePointer);
    }

    if (this.state !== "playing" || !this.flying || this.isResolving) {
      return;
    }

    const step = delta / 1000;
    const bubble = this.flying;
    bubble.image.x += bubble.vx * step;
    bubble.image.y += bubble.vy * step;

    if (bubble.image.x <= GRID_LEFT + RADIUS) {
      bubble.image.x = GRID_LEFT + RADIUS;
      bubble.vx = Math.abs(bubble.vx);
      this.addWallBounceSquash(bubble.image);
    }

    if (bubble.image.x >= WIDTH - GRID_LEFT - RADIUS) {
      bubble.image.x = WIDTH - GRID_LEFT - RADIUS;
      bubble.vx = -Math.abs(bubble.vx);
      this.addWallBounceSquash(bubble.image);
    }

    if (bubble.image.y <= GRID_TOP + RADIUS || this.hitExistingBubble(bubble.image.x, bubble.image.y)) {
      this.landFlyingBubble();
    }
  }

  private resetGame(startPlaying = true) {
    this.grid.forEach((bubble) => bubble.image.destroy());
    this.grid.clear();
    this.flying?.image.destroy();
    this.flying = null;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.shots = 0;
    this.isResolving = false;
    this.currentColor = this.randomShotColor();
    this.nextColor = this.randomShotColor();
    this.buildOpeningRows();
    this.refreshHud();
    this.refreshPreviews();
    this.drawAim();

    if (startPlaying) {
      this.setState("playing");
    }
  }

  private buildOpeningRows() {
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        if (row > 4 && Math.random() < 0.2) {
          continue;
        }
        this.addGridBubble(row, col, PLAY_COLORS[(row + col + Phaser.Math.Between(0, 2)) % PLAY_COLORS.length]);
      }
    }
  }

  private createBackdrop() {
    const sky = this.add.graphics();
    sky.fillGradientStyle(0xff9bd1, 0x8de8ff, 0xfff27a, 0xb5ff9a, 1);
    sky.fillRect(-1200, -1200, 2880, 3120);

    const bubbleBackdrops = [
      { x: -180, y: 120, r: 92, color: 0x4aa3ff, alpha: 0.3 },
      { x: 80, y: -80, r: 74, color: 0xffcf4a, alpha: 0.34 },
      { x: 420, y: -36, r: 88, color: 0xf65d68, alpha: 0.28 },
      { x: 650, y: 180, r: 112, color: 0x33c17b, alpha: 0.24 },
      { x: -90, y: 620, r: 126, color: 0x9b6dff, alpha: 0.23 },
      { x: 580, y: 720, r: 130, color: 0xffcf4a, alpha: 0.22 }
    ];

    bubbleBackdrops.forEach((bubble) => {
      sky.fillStyle(bubble.color, bubble.alpha);
      sky.fillCircle(bubble.x, bubble.y, bubble.r);
      sky.lineStyle(4, 0xffffff, 0.2);
      sky.strokeCircle(bubble.x, bubble.y, bubble.r - 5);
    });

    const playfield = this.add.graphics();
    playfield.fillStyle(0xfffbef, 0.94);
    playfield.fillRoundedRect(20, 64, WIDTH - 40, 604, 6);
    playfield.lineStyle(3, 0xffd166, 0.95);
    playfield.strokeRoundedRect(20, 64, WIDTH - 40, 604, 6);

    const wallWidth = 24;
    const walls = this.add.graphics();
    this.drawBrickWall(walls, GRID_LEFT - wallWidth, 64, wallWidth, 584);
    this.drawBrickWall(walls, WIDTH - GRID_LEFT, 64, wallWidth, 584, true);

    const floor = this.add.graphics();
    floor.fillGradientStyle(0x6a4cff, 0x00b8ff, 0x25d366, 0xffcf4a, 0.95);
    floor.fillRect(0, 648, WIDTH, 72);
    floor.lineStyle(3, 0xff4f6d, 0.85);
    floor.lineBetween(36, DANGER_Y, WIDTH - 36, DANGER_Y);
  }

  private drawBrickWall(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    width: number,
    height: number,
    flip = false
  ) {
    const brickHeight = 23;
    const mortar = 2;
    const palette = [0xff6b6b, 0xffa94d, 0xffd166, 0x4ecdc4, 0x9b6dff];
    const shadowX = flip ? 4 : -4;

    g.fillStyle(0x5a3a64, 0.16);
    g.fillRoundedRect(x + shadowX, y + 4, width, height, 6);
    g.fillStyle(0xfff4cf, 0.86);
    g.fillRoundedRect(x, y, width, height, 6);

    for (let rowY = y + mortar; rowY < y + height - mortar; rowY += brickHeight) {
      const row = Math.floor((rowY - y) / brickHeight);
      const inset = row % 2 === 0 ? mortar : 6;
      const brickX = x + inset;
      const brickWidth = width - inset - mortar;
      const brickColor = palette[row % palette.length];
      const dark = this.mixColor(brickColor, 0x2d1b45, 0.24);
      const light = this.mixColor(brickColor, 0xffffff, 0.22);
      const brickY = rowY;
      const h = Math.min(brickHeight - mortar, y + height - mortar - brickY);

      g.fillStyle(dark, 0.88);
      g.fillRoundedRect(brickX, brickY + 1, brickWidth, h, 3);
      g.fillStyle(brickColor, 0.96);
      g.fillRoundedRect(brickX, brickY, brickWidth, h - 1, 3);
      g.fillStyle(light, 0.34);
      g.fillRoundedRect(brickX + 2, brickY + 2, Math.max(4, brickWidth - 4), Math.max(3, h * 0.28), 2);
      g.lineStyle(1, 0xffffff, 0.42);
      g.strokeRoundedRect(brickX + 0.5, brickY + 0.5, brickWidth - 1, h - 2, 3);

      if (row % 2 === 1) {
        const capWidth = 5;
        const capX = flip ? x + width - capWidth - mortar : x + mortar;
        const capColor = palette[(row + 2) % palette.length];
        g.fillStyle(capColor, 0.92);
        g.fillRoundedRect(capX, brickY, capWidth, h - 1, 2);
        g.lineStyle(1, 0xffffff, 0.34);
        g.strokeRoundedRect(capX + 0.5, brickY + 0.5, capWidth - 1, h - 2, 2);
      }
    }

    g.lineStyle(3, 0xffffff, 0.62);
    g.lineBetween(flip ? x : x + width, y + 6, flip ? x : x + width, y + height - 8);
    g.lineStyle(2, 0x693d70, 0.32);
    g.strokeRoundedRect(x, y, width, height, 6);
  }

  private createTextures() {
    PLAY_COLORS.forEach((color) => {
      const key = this.textureKey(color);
      if (this.textures.exists(key)) {
        return;
      }
      const g = this.add.graphics();
      const s = BUBBLE_TEXTURE_SCALE;
      this.drawGlossyBubble(g, COLOR_HEX[color], s);
      g.generateTexture(key, BUBBLE_SIZE * s, BUBBLE_SIZE * s);
      g.destroy();
    });

    if (!this.textures.exists(this.textureKey("wild"))) {
      const g = this.add.graphics();
      const s = BUBBLE_TEXTURE_SCALE;
      this.drawGlossyWildBubble(g, s);
      g.generateTexture(this.textureKey("wild"), BUBBLE_SIZE * s, BUBBLE_SIZE * s);
      g.destroy();
    }
  }

  private drawGlossyBubble(g: Phaser.GameObjects.Graphics, color: number, scale: number) {
    const cx = (RADIUS + 2) * scale;
    const cy = (RADIUS + 2) * scale;
    const r = RADIUS * scale;
    const dark = this.mixColor(color, 0x0d1f35, 0.32);
    const light = this.mixColor(color, 0xffffff, 0.34);
    const softLight = this.mixColor(color, 0xffffff, 0.18);

    g.fillStyle(dark, 0.28);
    g.fillCircle(cx + r * 0.08, cy + r * 0.13, r * 1.02);
    g.fillStyle(color, 1);
    g.fillCircle(cx, cy, r * 0.98);
    g.fillStyle(softLight, 0.74);
    g.fillCircle(cx - r * 0.13, cy - r * 0.18, r * 0.78);
    g.fillStyle(dark, 0.22);
    g.fillEllipse(cx + r * 0.16, cy + r * 0.38, r * 1.2, r * 0.56, 32);
    g.fillStyle(light, 0.38);
    g.fillEllipse(cx - r * 0.16, cy - r * 0.38, r * 0.9, r * 0.42, 32);
    g.fillStyle(0xffffff, 0.78);
    g.fillEllipse(cx - r * 0.38, cy - r * 0.42, r * 0.34, r * 0.24, 24);
    g.fillStyle(0xffffff, 0.42);
    g.fillCircle(cx - r * 0.1, cy - r * 0.56, r * 0.09);
    g.lineStyle(2.4 * scale, 0xffffff, 0.62);
    g.strokeCircle(cx, cy, r * 0.86);
    g.lineStyle(1.2 * scale, dark, 0.34);
    g.strokeCircle(cx, cy, r * 0.98);
  }

  private drawGlossyWildBubble(g: Phaser.GameObjects.Graphics, scale: number) {
    const cx = (RADIUS + 2) * scale;
    const cy = (RADIUS + 2) * scale;
    const r = RADIUS * scale;

    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, r);
    PLAY_COLORS.forEach((color, index) => {
      const angle = (Math.PI * 2 * index) / PLAY_COLORS.length - Math.PI / 2;
      const px = cx + Math.cos(angle) * r * 0.32;
      const py = cy + Math.sin(angle) * r * 0.32;
      g.fillStyle(COLOR_HEX[color], 0.92);
      g.fillCircle(px, py, r * 0.46);
      g.fillStyle(this.mixColor(COLOR_HEX[color], 0xffffff, 0.28), 0.42);
      g.fillCircle(px - r * 0.12, py - r * 0.12, r * 0.24);
    });
    g.fillStyle(0xffffff, 0.36);
    g.fillCircle(cx, cy, r * 0.72);
    g.fillStyle(0x5439c9, 0.16);
    g.fillEllipse(cx + r * 0.15, cy + r * 0.38, r * 1.1, r * 0.5, 32);
    g.fillStyle(0xffffff, 0.82);
    g.fillEllipse(cx - r * 0.38, cy - r * 0.42, r * 0.34, r * 0.24, 24);
    g.fillStyle(0xffffff, 0.46);
    g.fillCircle(cx - r * 0.1, cy - r * 0.56, r * 0.09);
    g.lineStyle(2.6 * scale, 0xffffff, 0.72);
    g.strokeCircle(cx, cy, r * 0.86);
    g.lineStyle(1.2 * scale, 0x25314a, 0.28);
    g.strokeCircle(cx, cy, r * 0.98);
  }

  private mixColor(from: number, to: number, amount: number) {
    const inverse = 1 - amount;
    const r = Math.round(((from >> 16) & 0xff) * inverse + ((to >> 16) & 0xff) * amount);
    const g = Math.round(((from >> 8) & 0xff) * inverse + ((to >> 8) & 0xff) * amount);
    const b = Math.round((from & 0xff) * inverse + (to & 0xff) * amount);
    return (r << 16) | (g << 8) | b;
  }

  private createHud() {
    this.addSharpText(28, 24, "Bubble Shooter", {
      color: "#f9f7ef",
      fontFamily: "Inter, Arial",
      fontSize: "22px",
      fontStyle: "700"
    });
    this.scoreText = this.addSharpText(270, 20, "", {
      color: "#f9f7ef",
      fontFamily: "Inter, Arial",
      fontSize: "17px",
      fontStyle: "700"
    });
    this.comboText = this.addSharpText(270, 41, "", {
      color: "#ffe28a",
      fontFamily: "Inter, Arial",
      fontSize: "13px",
      fontStyle: "700"
    });
    this.createButton(418, 31, 72, 28, "PAUSE", () => this.pauseGame(), 6);

    this.addSharpText(32, 676, "NEXT", {
      color: "#dceaf0",
      fontFamily: "Inter, Arial",
      fontSize: "12px",
      fontStyle: "700"
    });
    this.nextPreview = this.setBubbleScale(this.add.image(84, 681, this.textureKey("blue")), 0.82);
  }

  private createShooter() {
    const base = this.add.graphics();
    base.fillStyle(0x17252f, 1);
    base.fillCircle(0, 0, 33);
    base.lineStyle(3, 0x7ed4ff, 0.7);
    base.strokeCircle(0, 0, 33);

    const barrel = this.add.rectangle(0, -27, 12, 54, 0x223b48).setOrigin(0.5, 1);
    this.currentPreview = this.setBubbleScale(this.add.image(0, 0, this.textureKey("red")));
    this.shooter = this.add.container(SHOOTER_X, SHOOTER_Y, [barrel, base, this.currentPreview]);
  }

  private createAimDots() {
    for (let i = 0; i < 19; i += 1) {
      const dot = this.add.circle(SHOOTER_X, SHOOTER_Y, 3.5, 0x293642, 0.45);
      this.aimDots.push(dot);
    }
  }

  private createMenuOverlay() {
    const tint = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x101820, 0.72);
    const title = this.addSharpText(WIDTH / 2, 210, "Bubble Shooter", {
      color: "#ffffff",
      fontFamily: "Inter, Arial",
      fontSize: "38px",
      fontStyle: "800"
    }).setOrigin(0.5);
    const wild = this.setBubbleScale(this.add.image(WIDTH / 2, 282, this.textureKey("wild")), 1.25);
    const subtitle = this.addSharpText(WIDTH / 2, 338, "Match colors. Chain combos. Wild bubbles match anything.", {
      align: "center",
      color: "#cfeaf5",
      fontFamily: "Inter, Arial",
      fontSize: "16px",
      wordWrap: { width: 330 }
    }).setOrigin(0.5);
    const play = this.createButton(WIDTH / 2, 420, 168, 46, "PLAY", () => this.resetGame(true), 31);
    this.menuOverlay = this.add.container(0, 0, [tint, title, wild, subtitle, play]);
    this.menuOverlay.setDepth(30);
  }

  private createPauseOverlay() {
    const tint = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x101820, 0.7);
    const title = this.addSharpText(WIDTH / 2, 250, "Paused", {
      color: "#ffffff",
      fontFamily: "Inter, Arial",
      fontSize: "34px",
      fontStyle: "800"
    }).setOrigin(0.5);
    const resume = this.createButton(WIDTH / 2, 330, 168, 42, "RESUME", () => this.resumeGame(), 31);
    const restart = this.createButton(WIDTH / 2, 386, 168, 42, "RESTART", () => this.resetGame(true), 31);
    const menu = this.createButton(WIDTH / 2, 442, 168, 42, "MENU", () => {
      this.resetGame(false);
      this.showMenu();
    }, 31);
    this.pauseOverlay = this.add.container(0, 0, [tint, title, resume, restart, menu]);
    this.pauseOverlay.setDepth(30);
    this.pauseOverlay.setVisible(false);
  }

  private createResultOverlay() {
    const tint = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x101820, 0.78);
    this.resultTitle = this.addSharpText(WIDTH / 2, 220, "", {
      color: "#ffffff",
      fontFamily: "Inter, Arial",
      fontSize: "34px",
      fontStyle: "800"
    }).setOrigin(0.5);
    this.resultStats = this.addSharpText(WIDTH / 2, 300, "", {
      align: "center",
      color: "#dceaf0",
      fontFamily: "Inter, Arial",
      fontSize: "17px",
      lineSpacing: 8
    }).setOrigin(0.5);
    const retry = this.createButton(WIDTH / 2, 410, 168, 42, "PLAY AGAIN", () => this.resetGame(true), 31);
    const menu = this.createButton(WIDTH / 2, 466, 168, 42, "MENU", () => {
      this.resetGame(false);
      this.showMenu();
    }, 31);
    this.resultOverlay = this.add.container(0, 0, [tint, this.resultTitle, this.resultStats, retry, menu]);
    this.resultOverlay.setDepth(30);
    this.resultOverlay.setVisible(false);
  }

  private createButton(
    x: number,
    y: number,
    width: number,
    height: number,
    label: string,
    onClick: () => void,
    depth = 10
  ) {
    const bg = this.add.rectangle(0, 0, width, height, 0x2e5363, 1);
    bg.setStrokeStyle(2, 0x7ed4ff, 0.9);
    const text = this.addSharpText(0, 0, label, {
      color: "#ffffff",
      fontFamily: "Inter, Arial",
      fontSize: height > 36 ? "16px" : "12px",
      fontStyle: "800"
    }).setOrigin(0.5);
    const button = this.add.container(x, y, [bg, text]);
    button.setSize(width, height);
    button.setDepth(depth);
    button.setInteractive({ useHandCursor: true });
    button.on("pointerover", () => bg.setFillStyle(0x386c7f, 1));
    button.on("pointerout", () => bg.setFillStyle(0x2e5363, 1));
    button.on("pointerup", (_pointer: Phaser.Input.Pointer, _localX: number, _localY: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }

  private addSharpText(
    x: number,
    y: number,
    text: string | string[],
    style: Phaser.Types.GameObjects.Text.TextStyle
  ) {
    return this.add.text(x, y, text, style).setResolution(TEXT_RESOLUTION);
  }

  private setState(state: GameState) {
    this.state = state;
    this.menuOverlay.setVisible(state === "menu");
    this.pauseOverlay.setVisible(state === "paused");
    this.resultOverlay.setVisible(state === "result");
    this.aimDots.forEach((dot) => dot.setVisible(state === "playing"));
  }

  private showMenu() {
    this.setState("menu");
  }

  private pauseGame() {
    if (this.state !== "playing") {
      return;
    }
    this.setState("paused");
    this.tweens.pauseAll();
  }

  private resumeGame() {
    if (this.state !== "paused") {
      return;
    }
    this.tweens.resumeAll();
    this.setState("playing");
    this.drawAim();
  }

  private resizeCamera() {
    const canvasWidth = this.scale.width;
    const canvasHeight = this.scale.height;
    const zoom = Math.min(canvasWidth / WIDTH, canvasHeight / HEIGHT);

    this.cameras.main.setViewport(0, 0, canvasWidth, canvasHeight);
    this.cameras.main.setZoom(zoom);
    this.cameras.main.centerOn(WIDTH / 2, HEIGHT / 2);
  }

  private handleAim(pointer: Phaser.Input.Pointer) {
    if (this.state !== "playing" || this.isResolving) {
      return;
    }

    this.hasPointerAim = true;
    this.syncAimToPointer(pointer);
  }

  private syncAimToPointer(pointer: Phaser.Input.Pointer) {
    const point = pointer.positionToCamera(this.cameras.main) as Phaser.Math.Vector2;
    const dx = point.x - SHOOTER_X;
    const dy = point.y - SHOOTER_Y;
    let angle = Math.atan2(dy, dx);
    const min = Phaser.Math.DegToRad(-165);
    const max = Phaser.Math.DegToRad(-15);
    angle = Phaser.Math.Clamp(angle, min, max);
    this.aimAngle = angle;
    this.shooter.rotation = angle + Math.PI / 2;
    this.drawAim();
  }

  private drawAim() {
    if (this.state !== "playing") {
      this.aimDots.forEach((dot) => dot.setVisible(false));
      return;
    }

    const points = this.projectAimPath();
    this.aimDots.forEach((dot, index) => {
      const point = points[index];
      dot.setVisible(Boolean(point));
      if (point) {
        dot.setPosition(point.x, point.y);
      }
    });
  }

  private projectAimPath() {
    const points: Phaser.Math.Vector2[] = [];
    let x = SHOOTER_X;
    let y = SHOOTER_Y;
    let vx = Math.cos(this.aimAngle);
    const vy = Math.sin(this.aimAngle);
    const spacing = 24;

    for (let i = 0; i < this.aimDots.length; i += 1) {
      x += vx * spacing;
      y += vy * spacing;
      if (x <= GRID_LEFT + RADIUS) {
        x = GRID_LEFT + RADIUS;
        vx *= -1;
      }
      if (x >= WIDTH - GRID_LEFT - RADIUS) {
        x = WIDTH - GRID_LEFT - RADIUS;
        vx *= -1;
      }
      if (y < GRID_TOP + 6 || this.hitExistingBubble(x, y, RADIUS * 1.2)) {
        break;
      }
      points.push(new Phaser.Math.Vector2(x, y));
    }
    return points;
  }

  private shoot() {
    if (this.state !== "playing" || this.isResolving || this.flying) {
      return;
    }

    this.syncAimToPointer(this.input.activePointer);
    const speed = 660;
    const image = this.setBubbleScale(
      this.add.image(SHOOTER_X, SHOOTER_Y - 24, this.textureKey(this.currentColor)).setDepth(5)
    );
    this.flying = {
      color: this.currentColor,
      image,
      vx: Math.cos(this.aimAngle) * speed,
      vy: Math.sin(this.aimAngle) * speed
    };
    this.currentColor = this.nextColor;
    this.nextColor = this.randomShotColor();
    this.shots += 1;
    this.refreshPreviews();
  }

  private landFlyingBubble() {
    if (!this.flying) {
      return;
    }

    const { row, col } = this.findLandingCell(this.flying.image.x, this.flying.image.y);
    const color = this.flying.color;
    this.flying.image.destroy();
    this.flying = null;
    this.addGridBubble(row, col, color, true);
    this.addImpactWobble(row, col);
    this.resolveAfterLanding(row, col);
  }

  private addWallBounceSquash(image: Phaser.GameObjects.Image) {
    this.tweens.killTweensOf(image);
    this.tweens.add({
      targets: image,
      scaleX: this.bubbleScale(0.86),
      scaleY: this.bubbleScale(1.12),
      duration: 55,
      ease: "Sine.easeOut",
      yoyo: true,
      onComplete: () => this.setBubbleScale(image)
    });
  }

  private addImpactWobble(row: number, col: number) {
    const impact = this.gridToWorld(row, col);
    const maxDistance = RADIUS * 7.5;

    this.grid.forEach((bubble) => {
      const home = this.gridToWorld(bubble.row, bubble.col);
      const distance = Phaser.Math.Distance.Between(impact.x, impact.y, home.x, home.y);

      if (distance > maxDistance) {
        return;
      }

      const direction = new Phaser.Math.Vector2(home.x - impact.x, home.y - impact.y);
      if (direction.lengthSq() === 0) {
        direction.set(0, 1);
      }
      direction.normalize();

      const normalizedDistance = Phaser.Math.Clamp(distance / maxDistance, 0, 1);
      const strength = Math.pow(1 - normalizedDistance, 2.45);

      if (strength < 0.018) {
        return;
      }

      const offset = 1 + strength * 16;
      const delay = Math.max(0, distance - RADIUS * 0.6) * 0.95;

      this.tweens.killTweensOf(bubble.image);
      bubble.image.setPosition(home.x, home.y);
      this.tweens.add({
        targets: bubble.image,
        x: home.x + direction.x * offset,
        y: home.y + direction.y * offset,
        scaleX: this.bubbleScale(1 + strength * 0.16),
        scaleY: this.bubbleScale(1 - strength * 0.1),
        duration: 80 + strength * 35,
        delay,
        ease: "Sine.easeOut",
        yoyo: true,
        onComplete: () => {
          this.tweens.add({
            targets: bubble.image,
            x: home.x - direction.x * offset * 0.28,
            y: home.y - direction.y * offset * 0.28,
            duration: 70,
            ease: "Sine.easeInOut",
            yoyo: true,
            onComplete: () => {
              bubble.image.setPosition(home.x, home.y);
              this.setBubbleScale(bubble.image);
            }
          });
        }
      });
    });
  }

  private resolveAfterLanding(row: number, col: number) {
    this.isResolving = true;
    const matches = this.findMatchingCluster(row, col);

    if (matches.length >= 3) {
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      const comboMultiplier = Math.min(this.combo, 8);
      this.score += matches.length * 10 * comboMultiplier;
      this.popBubbles(matches, () => {
        const floaters = this.findFloatingBubbles();
        this.dropBubbles(floaters, () => {
          this.score += floaters.length * 15 * comboMultiplier;
          this.finishTurn(true);
        });
      });
    } else {
      this.combo = 0;
      this.finishTurn(false);
    }
  }

  private finishTurn(scored: boolean) {
    this.refreshHud();
    this.isResolving = false;
    this.drawAim();
    this.checkEndState();
  }

  private popBubbles(keys: string[], onComplete: () => void) {
    let remaining = keys.length;
    keys.forEach((key, index) => {
      const bubble = this.grid.get(key);
      if (!bubble) {
        remaining -= 1;
        return;
      }
      this.grid.delete(key);
      this.addBubbleExplosion(bubble.image.x, bubble.image.y, bubble.color, index * 16);
      this.tweens.add({
        targets: bubble.image,
        scale: this.bubbleScale(1.45),
        alpha: 0,
        duration: 210,
        delay: index * 16,
        ease: "Expo.easeOut",
        onComplete: () => {
          bubble.image.destroy();
          remaining -= 1;
          if (remaining === 0) {
            onComplete();
          }
        }
      });
    });
  }

  private addBubbleExplosion(x: number, y: number, color: BubbleColor, delay: number) {
    const shardCount = 30;
    const baseColor = this.explosionColor(color);

    for (let i = 0; i < shardCount; i += 1) {
      const angle = (Math.PI * 2 * i) / shardCount + Phaser.Math.FloatBetween(-0.28, 0.28);
      const startDistance = Phaser.Math.FloatBetween(2, RADIUS * 0.7);
      const travelDistance = Phaser.Math.Between(34, 86);
      const shardColor = this.shardColor(color, baseColor, i);
      const shard = this.add
        .rectangle(
          x + Math.cos(angle) * startDistance,
          y + Math.sin(angle) * startDistance,
          Phaser.Math.Between(4, 10),
          Phaser.Math.Between(4, 10),
          shardColor,
          shardColor === 0xffffff ? 0.55 : 0.95
        )
        .setDepth(22)
        .setStrokeStyle(1, 0xffffff, 0.16);

      this.tweens.add({
        targets: shard,
        x: shard.x + Math.cos(angle) * travelDistance,
        y: shard.y + Math.sin(angle) * travelDistance,
        angle: Phaser.Math.Between(-180, 180),
        alpha: 0,
        scale: 0.15,
        duration: Phaser.Math.Between(300, 460),
        delay,
        ease: "Expo.easeOut",
        onComplete: () => shard.destroy()
      });
    }

    for (let i = 0; i < 12; i += 1) {
      const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
      const spark = this.add
        .circle(x, y, Phaser.Math.FloatBetween(1.8, 3.4), i % 3 === 0 ? 0xffffff : baseColor, 0.95)
        .setDepth(23);
      const distance = Phaser.Math.Between(48, 104);

      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance,
        alpha: 0,
        scale: 0.1,
        duration: Phaser.Math.Between(360, 560),
        delay: delay + Phaser.Math.Between(0, 45),
        ease: "Quart.easeOut",
        onComplete: () => spark.destroy()
      });
    }

    const ring = this.add.circle(x, y, RADIUS * 0.9).setDepth(21);
    ring.setStrokeStyle(4, baseColor, color === "wild" ? 0.8 : 0.55);
    this.tweens.add({
      targets: ring,
      radius: RADIUS * 2.45,
      alpha: 0,
      duration: 260,
      delay,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy()
    });

    const flash = this.add.circle(x, y, RADIUS * 0.7, 0xffffff, 0.42).setDepth(21);
    this.tweens.add({
      targets: flash,
      radius: RADIUS * 2.05,
      alpha: 0,
      duration: 230,
      delay,
      ease: "Quad.easeOut",
      onComplete: () => flash.destroy()
    });
  }

  private dropBubbles(keys: string[], onComplete: () => void) {
    if (keys.length === 0) {
      onComplete();
      return;
    }

    let remaining = keys.length;
    keys.forEach((key) => {
      const bubble = this.grid.get(key);
      if (!bubble) {
        remaining -= 1;
        return;
      }
      this.grid.delete(key);
      this.tweens.add({
        targets: bubble.image,
        y: HEIGHT + 48,
        angle: Phaser.Math.Between(-140, 140),
        alpha: 0,
        duration: 520,
        ease: "Cubic.easeIn",
        onComplete: () => {
          bubble.image.destroy();
          remaining -= 1;
          if (remaining === 0) {
            onComplete();
          }
        }
      });
    });
  }

  private checkEndState() {
    if (this.grid.size === 0) {
      this.endGame("You cleared it!");
      return;
    }

    const hasReachedDanger = Array.from(this.grid.values()).some((bubble) => {
      return this.gridToWorld(bubble.row, bubble.col).y + RADIUS >= DANGER_Y;
    });

    if (hasReachedDanger) {
      this.endGame("Game Over");
    }
  }

  private endGame(text: string) {
    this.flying?.image.destroy();
    this.flying = null;
    this.resultTitle.setText(text);
    this.resultStats.setText([
      `Score ${this.score}`,
      `Shots ${this.shots}`,
      `Best combo x${Math.max(this.bestCombo, 1)}`
    ]);
    this.setState("result");
  }

  private addGridBubble(row: number, col: number, color: BubbleColor, animate = false) {
    const pos = this.gridToWorld(row, col);
    const image = this.setBubbleScale(this.add.image(pos.x, pos.y, this.textureKey(color)));
    image.setDepth(2);
    if (animate) {
      image.setScale(this.bubbleScale(0.96), this.bubbleScale(1.04));
      this.tweens.add({
        targets: image,
        scaleX: this.bubbleScale(1.08),
        scaleY: this.bubbleScale(0.94),
        duration: 90,
        ease: "Sine.easeOut",
        yoyo: true,
        onComplete: () => this.setBubbleScale(image)
      });
    }
    const bubble: GridBubble = { row, col, color, image };
    this.grid.set(this.key(row, col), bubble);
    return bubble;
  }

  private setBubbleScale(image: Phaser.GameObjects.Image, multiplier = 1) {
    image.setScale(this.bubbleScale(multiplier));
    return image;
  }

  private bubbleScale(multiplier = 1) {
    return BUBBLE_BASE_SCALE * multiplier;
  }

  private findLandingCell(x: number, y: number) {
    const candidates: Array<{ row: number; col: number; distance: number }> = [];
    const estimateRow = Phaser.Math.Clamp(Math.round((y - GRID_TOP) / ROW_GAP), 0, MAX_ROWS - 1);

    for (let row = Math.max(0, estimateRow - 2); row <= Math.min(MAX_ROWS - 1, estimateRow + 2); row += 1) {
      for (let col = 0; col < COLS; col += 1) {
        if (this.grid.has(this.key(row, col))) {
          continue;
        }
        const pos = this.gridToWorld(row, col);
        candidates.push({ row, col, distance: Phaser.Math.Distance.Between(x, y, pos.x, pos.y) });
      }
    }

    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0] ?? { row: 0, col: Math.floor(COLS / 2), distance: 0 };
  }

  private findMatchingCluster(row: number, col: number) {
    const start = this.grid.get(this.key(row, col));
    if (!start) {
      return [];
    }

    const candidateColors = start.color === "wild" ? this.neighborPlayColors(row, col) : [start.color as PlayColor];
    let bestCluster: string[] = [];

    candidateColors.forEach((targetColor) => {
      const cluster = this.collectClusterForColor(row, col, targetColor);
      if (cluster.length > bestCluster.length) {
        bestCluster = cluster;
      }
    });

    return bestCluster.length > 0 ? bestCluster : [this.key(row, col)];
  }

  private collectClusterForColor(row: number, col: number, targetColor: PlayColor) {
    const queue = [this.key(row, col)];
    const visited = new Set<string>(queue);

    while (queue.length > 0) {
      const key = queue.shift()!;
      const bubble = this.grid.get(key);
      if (!bubble) {
        continue;
      }
      this.neighborCells(bubble.row, bubble.col).forEach((cell) => {
        const neighborKey = this.key(cell.row, cell.col);
        const neighbor = this.grid.get(neighborKey);
        if (neighbor && this.matchesColor(neighbor.color, targetColor) && !visited.has(neighborKey)) {
          visited.add(neighborKey);
          queue.push(neighborKey);
        }
      });
    }

    return Array.from(visited);
  }

  private neighborPlayColors(row: number, col: number) {
    const colors = new Set<PlayColor>();
    this.neighborCells(row, col).forEach((cell) => {
      const bubble = this.grid.get(this.key(cell.row, cell.col));
      if (bubble && bubble.color !== "wild") {
        colors.add(bubble.color);
      }
    });
    return colors.size > 0 ? Array.from(colors) : PLAY_COLORS;
  }

  private matchesColor(color: BubbleColor, targetColor: PlayColor) {
    return color === "wild" || color === targetColor;
  }

  private explosionColor(color: BubbleColor) {
    if (color === "wild") {
      return 0xffffff;
    }
    return COLOR_HEX[color];
  }

  private shardColor(color: BubbleColor, baseColor: number, index: number) {
    if (color === "wild") {
      return index % 5 === 0 ? 0xffffff : COLOR_HEX[PLAY_COLORS[index % PLAY_COLORS.length]];
    }
    return index % 6 === 0 ? 0xffffff : baseColor;
  }

  private findFloatingBubbles() {
    const anchored = new Set<string>();
    const queue: string[] = [];

    for (let col = 0; col < COLS; col += 1) {
      const key = this.key(0, col);
      if (this.grid.has(key)) {
        anchored.add(key);
        queue.push(key);
      }
    }

    while (queue.length > 0) {
      const key = queue.shift()!;
      const bubble = this.grid.get(key);
      if (!bubble) {
        continue;
      }
      this.neighborCells(bubble.row, bubble.col).forEach((cell) => {
        const neighborKey = this.key(cell.row, cell.col);
        if (this.grid.has(neighborKey) && !anchored.has(neighborKey)) {
          anchored.add(neighborKey);
          queue.push(neighborKey);
        }
      });
    }

    return Array.from(this.grid.keys()).filter((key) => !anchored.has(key));
  }

  private hitExistingBubble(x: number, y: number, threshold = RADIUS * 1.82) {
    return Array.from(this.grid.values()).some((bubble) => {
      const pos = this.gridToWorld(bubble.row, bubble.col);
      return Phaser.Math.Distance.Between(x, y, pos.x, pos.y) <= threshold;
    });
  }

  private neighborCells(row: number, col: number) {
    const diagonal = row % 2 === 0
      ? [
        { row: row - 1, col: col - 1 },
        { row: row - 1, col },
        { row: row + 1, col: col - 1 },
        { row: row + 1, col }
      ]
      : [
        { row: row - 1, col },
        { row: row - 1, col: col + 1 },
        { row: row + 1, col },
        { row: row + 1, col: col + 1 }
      ];

    return [
      { row, col: col - 1 },
      { row, col: col + 1 },
      ...diagonal
    ].filter((cell) => cell.row >= 0 && cell.row < MAX_ROWS && cell.col >= 0 && cell.col < COLS);
  }

  private gridToWorld(row: number, col: number) {
    return {
      x: GRID_LEFT + RADIUS + col * DIAMETER + (row % 2) * RADIUS,
      y: GRID_TOP + RADIUS + row * ROW_GAP
    };
  }

  private refreshHud() {
    this.scoreText.setText(`Score ${this.score}`);
    this.comboText.setText(this.combo > 1 ? `Combo x${this.combo}` : "Combo x1");
  }

  private refreshPreviews() {
    this.currentPreview.setTexture(this.textureKey(this.currentColor));
    this.nextPreview.setTexture(this.textureKey(this.nextColor));
  }

  private randomShotColor() {
    if (Math.random() < WILD_BUBBLE_CHANCE) {
      return "wild";
    }
    return this.randomAvailablePlayColor();
  }

  private randomAvailablePlayColor() {
    const active = new Set(
      Array.from(this.grid.values())
        .map((bubble) => bubble.color)
        .filter((color): color is PlayColor => color !== "wild")
    );
    const palette = PLAY_COLORS.filter((color) => active.has(color));
    return Phaser.Utils.Array.GetRandom(palette.length > 0 ? palette : PLAY_COLORS);
  }

  private textureKey(color: BubbleColor) {
    return `bubble-${color}`;
  }

  private key(row: number, col: number) {
    return `${row}:${col}`;
  }
}
