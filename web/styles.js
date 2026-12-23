/* The style showcase: the chosen look in each colourway, and an agreement before carrying on. */
window.GLStyles = (function () {
  var el = window.GLApp.el;
  // picture(palette) gives an image address (or a promise of one); then(id) runs only if they agree
  function ask(look, title, picture, then) {
    var list = window.GLPalettes.all[look], on = window.GLPalettes.chosen(look) || list[0].id;
    var box = el('dialog', '', 'styles'), row = el('div', '', 'swatches');
    box.setAttribute('aria-label', title);
    box.appendChild(el('h2', title));
    box.appendChild(el('p', 'Tap the colours you like best.', 'lede'));
    list.forEach(function (p) {
      var b = el('button', '', 'swatch'), img = el('img'); b.type = 'button'; img.alt = '';
      b.setAttribute('aria-pressed', p.id === on ? 'true' : 'false');
      b.appendChild(img); b.appendChild(el('span', p.name));
      b.onclick = function () {
        on = p.id;
        [].forEach.call(row.children, function (n) { n.setAttribute('aria-pressed', n === b ? 'true' : 'false'); });
      };
      row.appendChild(b);
      Promise.resolve(picture(p.id)).then(function (src) {
        if (!src) { // no sample picture: show the colours themselves
          var c = p.map ? Object.values(p.map) : Object.keys(list[1].map), chip = el('i');
          chip.style.cssText = 'display:block;height:96px;border-radius:8px;background:linear-gradient(135deg,' + c[0] + ' 45%,' + c[1] + ' 45% 75%,' + c[3 % c.length] + ' 75%)';
          b.replaceChild(chip, img);
        } else img.src = src;
      }, function (e) { window.GLApp.say(e.message, true); });
    });
    box.appendChild(row);
    var foot = el('div', '', 'row2'), yes = el('button', 'I agree, continue', 'btn'), no = el('button', 'Back', 'link');
    yes.type = no.type = 'button';
    yes.onclick = function () { window.GLPalettes.keep(look, on); box.close(); then(on); };
    no.onclick = function () { box.close(); };
    foot.appendChild(yes); foot.appendChild(no); box.appendChild(foot);
    box.onclose = function () { box.remove(); };
    document.body.appendChild(box);
    box.showModal();
  }
  return { ask: ask };
})();
