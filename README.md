# Jhingur (झींगुर, "cricket")

Text by sound. Phones chirp messages to each other with no internet, SIM or
Bluetooth, and every phone that hears a message sings it on.

Built with Claude by students at BITS Pilani, Pilani campus.

## Why

In a flood, a blackout or a packed fest ground, networks fail first. Phones still
have a speaker and a microphone. One phone's sound does not carry far, so Jhingur
relays: each phone repeats what it hears, for up to five relays.

## Try it

1. Run `npm start` and open http://localhost:8000. Play with the field of crickets.
2. Host it (see below) and open the link on two phones.
3. Turn the volume up, press **Start listening** on both, and send something.

Browsers only allow the microphone on `https://` or `localhost`.

## Host it

It is a static site with no build step. Push the folder to GitHub, then import the
repo in Vercel or turn on GitHub Pages. Open the page once while online and it is
saved on the phone. After that it opens with no connection.

## How it works

| File | Job |
| --- | --- |
| `js/modem.js` | Bytes to sound and back: Reed-Solomon, CRC, FFT matched filter, note detection |
| `js/mesh.js` | Message format and relay rules |
| `js/air.js` | Simulated air: distance, echo, noise, a cheap speaker, clock drift |
| `js/field.js` | The field demo, which runs the real modem through the simulated air |
| `js/talk.js`, `js/mic.js` | Microphone, speaker, message log |
| `sw.js` | Offline copy of the app |

**Sound.** 1.5 to 6 kHz, 96 notes 46.875 Hz apart. One chirp lasts 64 ms and is two
notes at once, 16 choices each, so it carries one byte. Chirps rotate through three
bands so an echo does not land on the next chirp.

**Why one chirp is one byte.** Reed-Solomon over GF(256) repairs whole bytes. One
lost chirp costs one repair. The receiver also marks its least certain chirps, and
a chirp known to be doubtful costs half as much to repair.

**Relay rules.** Wait for silence, then a random pause. Stay quiet if two neighbours
already repeated it. Stop after five relays. Hearing your own message with a higher hop
count means someone passed it on, and otherwise the phone tries again.

## Tests

`npm test` sends messages through simulated air, 20 per condition. Last run:

| Condition | Read correctly |
| --- | --- |
| Noise as loud as the signal | 100% |
| Noise 10 dB louder than the signal | 100% |
| Hall, echoes louder than the direct sound | 100% |
| Echo, cheap speaker, noise and clock drift together | 100% |

It also checks that two minutes of loud noise never produces a message.

`node test/wav.js out.wav "message" 0` writes a noisy recording for testing
**Read a recording**.

These are simulations. Range between real phones depends on the speakers, the
volume and the place, and has to be measured.

## Limits

- Messages are public and names are not verified.
- About 8 characters a second.
- The page has to stay open on screen. Phones stop the microphone in the background.
- Low-bitrate voice notes can damage a message. Send recordings as files if you can.

## License

MIT. The Khand and Mukta fonts are under the SIL Open Font License (see `fonts/`).
