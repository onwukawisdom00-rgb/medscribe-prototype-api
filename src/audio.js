// Looks at the first bytes of a recording to find its real format. Phones often label files
// wrongly, and Groq only accepts: flac mp3 mp4 mpeg mpga m4a ogg opus wav webm.

/** Returns 'wav' | 'mp3' | 'ogg' | 'flac' | 'webm' | 'm4a' | 'mp4' | 'aac' | 'amr' | null. */
function sniff(b) {
  if (!Buffer.isBuffer(b) || b.length < 12) return null;
  const at = (i, s) => b.toString('latin1', i, i + s.length) === s;
  if (at(0, 'RIFF') && at(8, 'WAVE')) return 'wav';
  if (at(0, 'OggS')) return 'ogg';
  if (at(0, 'fLaC')) return 'flac';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (at(0, '#!AMR')) return 'amr';
  if (at(4, 'ftyp')) {
    const brand = b.toString('latin1', 8, 12);
    if (brand.startsWith('3g')) return 'amr'; // 3GP voice notes are usually AMR inside
    return /^(M4A|M4B|mp42|isom|iso2)/.test(brand) ? 'm4a' : 'mp4';
  }
  if (at(0, 'ID3')) return 'mp3';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? 'aac' : 'mp3';
  return null;
}

module.exports = { sniff };
