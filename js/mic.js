/* Audio worklet: hands raw microphone samples to the page. */
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (x) for (let i = 0; i < x.length; i++) { this.b[this.n++] = x[i]; if (this.n === 2048) { this.port.postMessage(this.b); this.n = 0; } }
    return true;
  }
}
registerProcessor('mic', Mic);
