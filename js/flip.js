// Flips the card between the portfolio side and the hobbies side.
// Holding the pointer on the photo fills the ring, then flips; clicking flips back.
const HOLD_MS = 850;
const RING_LENGTH = 2 * Math.PI * 38; // 38 = the ring's radius in index.html

class FlipCard {
  constructor() {
    this.card = document.getElementById("flipCard");
    this.toHobbies = document.getElementById("flipToggleBtn");
    this.toPortfolio = document.getElementById("flipBackBtn");
    this.ring = document.querySelector(".progress-ring__circle");
    this.arrow = document.getElementById("hoverArrowCallout");
    this.holding = false;
    this.holdStart = 0;
    // If the pointer is still on the button after flipping back, it has to leave before it can start again
    this.waitingForLeave = false;

    this.ring.setAttribute("stroke-dasharray", RING_LENGTH);
    this.setRing(0);
    this.addListeners();
    this.updateControls();
  }

  get isFlipped() {
    return this.card.classList.contains("flipped");
  }

  get canFlip() {
    return !this.isFlipped && !this.waitingForLeave;
  }

  addListeners() {
    this.toHobbies.addEventListener("pointerenter", () => this.startHold());
    this.toHobbies.addEventListener("pointerleave", () => {
      if (this.holding) this.cancelHold();
      this.waitingForLeave = false;
    });
    this.toHobbies.addEventListener("pointercancel", () => this.cancelHold());
    this.toHobbies.addEventListener("keydown", (e) => {
      if (e.key === " " || e.key === "Enter") this.flipSoon();
    });
    this.toHobbies.addEventListener("click", () => {
      if ("ontouchstart" in window) this.flipSoon();
    });
    this.toPortfolio.addEventListener("click", () => this.showPortfolio());

    document.addEventListener("keydown", (e) => {
      if (this.isFlipped && (e.key === "ArrowLeft" || e.key === "Escape")) {
        this.toPortfolio.focus();
        this.showPortfolio();
      } else if (!this.isFlipped && e.key === "ArrowRight") {
        this.toHobbies.focus();
        this.flipSoon();
      }
    });
  }

  // --- Holding the pointer on the button ---

  startHold() {
    if (!this.canFlip) return;
    this.setShaking(true);
    this.holding = true;
    this.holdStart = performance.now();
    requestAnimationFrame((now) => this.holdFrame(now));
  }

  holdFrame(now) {
    if (!this.holding) return;
    const progress = Math.min(Math.max((now - this.holdStart) / HOLD_MS, 0), 1);
    this.setRing(progress);
    if (progress < 1) requestAnimationFrame((next) => this.holdFrame(next));
    else this.showHobbies();
  }

  cancelHold() {
    this.holding = false;
    this.setRing(0);
    this.setShaking(false);
  }

  // Taps and key presses: a quick shake, then flip
  flipSoon() {
    if (!this.canFlip) return;
    this.cancelHold();
    this.setShaking(true);
    this.setRing(1);
    setTimeout(() => this.showHobbies(), 220);
  }

  // --- The two sides ---

  showHobbies() {
    this.cancelHold();
    this.card.classList.add("flipped");
    document.body.classList.add("hobbies-bg");
    this.updateControls();
  }

  showPortfolio() {
    this.cancelHold();
    this.waitingForLeave = this.toPortfolio.matches(":hover");
    this.card.classList.remove("flipped");
    document.body.classList.remove("hobbies-bg");
    this.updateControls();
  }

  updateControls() {
    this.toHobbies.style.display = this.isFlipped ? "none" : "block";
    this.toPortfolio.style.display = this.isFlipped ? "block" : "none";
    this.arrow.style.opacity = this.isFlipped ? "0" : "1";
  }

  setRing(progress) {
    this.ring.setAttribute("stroke-dashoffset", RING_LENGTH * (1 - progress));
  }

  setShaking(on) {
    document.body.classList.toggle("vibrate-moderate", on);
  }
}

new FlipCard();
