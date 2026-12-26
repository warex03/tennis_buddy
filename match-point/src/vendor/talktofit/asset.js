// From TalktoFit 3D Exercises by Mustafa Cihat Aykaş, MIT licence: https://github.com/cihataykas/talktofit-3d-exercises
/** Reads the files described in docs/FORMAT.md. */
export class Asset {
    header;
    bytes;
    start;
    constructor(header, bytes, start = 0) {
        this.header = header;
        this.bytes = bytes;
        this.start = start;
    }
    has(key) {
        return key in this.header.layout;
    }
    array(key, Type) {
        const span = this.header.layout[key];
        if (!span)
            throw new Error(`Missing section "${key}"`);
        const [offset, size] = span;
        const from = this.start + offset;
        if (offset < 0 || from + size > this.bytes.byteLength || size % Type.BYTES_PER_ELEMENT) {
            throw new Error(`Damaged section "${key}"`);
        }
        return new Type(this.bytes, from, size / Type.BYTES_PER_ELEMENT);
    }
    floats(key) {
        return this.array(key, Float32Array);
    }
}
/** A clip is one file: "TTF1", the payload offset, a JSON header, the payload. */
export function readClip(bytes) {
    const view = new DataView(bytes);
    if (bytes.byteLength < 16 || view.getUint32(0) !== 0x54544631)
        throw new Error('Not a TTF1 clip');
    const start = view.getUint32(4, true);
    if (start < 16 || start % 16 || start >= bytes.byteLength)
        throw new Error('Damaged TTF1 clip');
    const header = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, start - 8)));
    return new Asset(header, bytes, start);
}
async function get(url, signal) {
    const response = await fetch(url, { signal });
    if (!response.ok)
        throw new Error(`${response.status} for ${url}`);
    return response;
}
/** Fetches clips, and keeps the rigs and equipment that many clips share. */
/**
 * Changed for this page: every exercise is one file with both bodies' clips and its equipment,
 * so a phone makes one request. PACK, uint32 payload offset, JSON {name: [offset, bytes]}, payload.
 */
export class Library {
    packs = new Map();
    files = new Map();
    constructor(base) {
        this.base = base;
    }
    open(path) {
        let pack = this.packs.get(path);
        if (!pack) {
            pack = get(`${this.base}/${path}.bin`).then((r) => r.arrayBuffer()).then((bytes) => {
                const view = new DataView(bytes);
                if (view.getUint32(0) !== 0x5041434b) throw new Error('Not a pack');
                const start = view.getUint32(4, true);
                const layout = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 8, start - 8)));
                for (const [name, [from, size]] of Object.entries(layout)) this.files.set(name, [bytes, start + from, size]);
            });
            // A failed download may be tried again.
            pack.catch(() => this.packs.delete(path));
            this.packs.set(path, pack);
        }
        return pack;
    }
    async clip(id, sex, signal) {
        await this.open(`x/${id}`);
        signal?.throwIfAborted();
        const [bytes, from, size] = this.files.get(`clips/${id}-${sex}.bin`);
        return readClip(bytes.slice(from, from + size));
    }
    async rig(name) {
        await this.open(`b/${name}`);
        return this.asset(`rigs/${name}`);
    }
    async equipment(name) {
        return this.asset(`equipment/${name}`);
    }
    skin(sex) {
        return `${this.base}/b/${sex}.jpg`;
    }
    asset(path) {
        const [json, at, length] = this.files.get(`${path}.json`);
        const [bytes, from] = this.files.get(`${path}.bin`);
        return new Asset(JSON.parse(new TextDecoder().decode(new Uint8Array(json, at, length))), bytes, from);
    }
}
