/* The smallest PDF that does the job: one full-page JPEG per page. Used for the print flyer and the postcards. */
window.GLPdf = (function () {
  // pages: [{ jpeg: Uint8Array, w, h }] in pixels; width and height: the paper in points (72 to the inch)
  function make(pages, width, height) {
    var enc = new TextEncoder(), parts = [], at = 0, offsets = [];
    var add = function (x) { var b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); at += b.length; };
    var object = function (n, head, stream) {
      offsets[n] = at;
      add(n + ' 0 obj\n' + head + '\n');
      if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); }
      add('endobj\n');
    };
    var seen = [], images = 0;
    add('%PDF-1.4\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    var next = 3, kids = [];
    pages.forEach(function (p) {
      // a picture used on several pages (every card front) is stored once
      var image = seen.filter(function (s) { return s.jpeg === p.jpeg; })[0];
      if (!image) {
        image = { jpeg: p.jpeg, id: next++, name: 'I' + images++ };
        seen.push(image);
        object(image.id, '<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>', p.jpeg);
      }
      var text = enc.encode('q ' + width + ' 0 0 ' + height + ' 0 0 cm /' + image.name + ' Do Q');
      var content = next++, page = next++;
      object(content, '<< /Length ' + text.length + ' >>', text);
      object(page, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + width + ' ' + height + '] /Resources << /XObject << /' + image.name + ' ' + image.id + ' 0 R >> >> /Contents ' + content + ' 0 R >>');
      kids.push(page + ' 0 R');
    });
    object(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + kids.length + ' >>');
    var table = at;
    add('xref\n0 ' + next + '\n0000000000 65535 f \n');
    for (var n = 1; n < next; n++) add(('000000000' + offsets[n]).slice(-10) + ' 00000 n \n');
    add('trailer\n<< /Size ' + next + ' /Root 1 0 R >>\nstartxref\n' + table + '\n%%EOF');
    return new Blob(parts, { type: 'application/pdf' });
  }

  var jpegBytes = function (canvas) {
    return new Promise(function (res) { canvas.toBlob(res, 'image/jpeg', .92); }).then(function (b) { return b.arrayBuffer(); }).then(function (a) { return new Uint8Array(a); });
  };

  return { make: make, jpeg: jpegBytes };
})();
