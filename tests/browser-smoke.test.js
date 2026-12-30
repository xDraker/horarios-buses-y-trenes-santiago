const {selectMode}=require('./helpers/navigation.cjs');
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const browser = await chromium.launch({headless:true,...(process.env.TEST_BROWSER_PATH?{executablePath:process.env.TEST_BROWSER_PATH}:{})});
  const page = await browser.newPage();
  const pageErrors = [];
  // The historical fixture is fixed to December 2026; do not use the runner's current date.
  await page.clock.setFixedTime(new Date('2026-12-18T17:35:00Z'));
  await page.addInitScript(() => {
    window.__intervalDelays = [];
    const originalSetInterval = window.setInterval.bind(window);
    window.setInterval = (callback, delay, ...args) => {
      window.__intervalDelays.push(delay);
      return originalSetInterval(callback, delay, ...args);
    };
  });
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:4173'?route.continue():route.abort());

  try {
    await page.goto('http://127.0.0.1:4173/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => {
      const source = document.getElementById('gtfsSource');
      return source && source.textContent.startsWith('GTFS ');
    }, undefined, { timeout: 90000 });

    // El nombre accesible debe coincidir con el nombre de marca visible.
    const brand = page.getByRole('link', {name: /Horarios de Buses y Trenes en Santiago RED Movilidad/});
    assert.equal(await brand.getAttribute('href'), '#inicio');
    const method=page.locator('#arrivalMethodDisclosure');
    assert.equal(await method.evaluate(e=>e.open),false);
    await method.locator('summary').click();
    assert.ok(await method.locator('p').isVisible());
    const contrasts = await page.evaluate(() => {
      const selectors = [
        '.top > .brand small', '.top .brand-title', '#arrivalSourceNote',
        '#arrivalResults .empty-state > span', '#arrivalsPanel > .method-note > p',
        'main > .footnote', 'body > footer > div:first-child',
        'footer .creator-copyright', 'footer .creator-copyright a'
      ];
      const luminance = color => color.match(/\d+(?:\.\d+)?/g).slice(0, 3)
        .map(value => Number(value) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
        .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
      return selectors.flatMap(selector => {
        const elements = [...document.querySelectorAll(selector)];
        if (!elements.length) return [{selector, ratio: 0}];
        return elements.map(element => {
          let background = element;
          while (background && getComputedStyle(background).backgroundColor === 'rgba(0, 0, 0, 0)') {
            background = background.parentElement;
          }
          const values = [luminance(getComputedStyle(element).color),
            luminance(background ? getComputedStyle(background).backgroundColor : 'rgb(255, 255, 255)')];
          return {selector, ratio: (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05)};
        });
      });
    });
    for (const {selector, ratio} of contrasts) {
      assert.ok(ratio >= 4.5, `${selector}: contraste ${ratio.toFixed(2)} < 4,5:1`);
    }

    await method.locator('summary').click();
    assert.equal(await method.locator('p').isVisible(),false);
    await page.evaluate(()=>scrollTo(0,0));
    // La página debe abrir directamente en Próximas Llegadas.
    assert.equal(await page.locator('#arrivalsPanel').isVisible(), true,
      'Próximas Llegadas debe ser la pestaña inicial');
    assert.equal(await page.locator('.mode-button[data-mode="arrivals"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('[id$="Ip"]').count(),0,'No deben existir controles de ubicación por IP');
    for(const id of ['locateArrival','locatePlanner','locateLastTrains'])assert.equal(await page.locator('#'+id).count(),1);
    assert.equal(await page.locator('#plannerPanel').isVisible(), false,
      'El Planificador no debe ser la pestaña inicial');

    const modes = [
      ['arrivals', 'arrivalsPanel'],
      ['daily', 'dailyPanel'],
      ['po', 'poPanel'],
      ['planner', 'plannerPanel'],
      ['last', 'lastPanel'],
      ['bus', 'busPanel'],
      ['sheets', 'sheetsPanel'],
      ['redts', 'redtsPanel']
    ];

    for (const [mode, panelId] of modes) {
      await selectMode(page,mode);
      await page.waitForFunction(id => !document.getElementById(id).hidden, panelId);
      for (const [, otherId] of modes) {
        if (otherId !== panelId) {
          assert.equal(await page.locator('#' + otherId).isVisible(), false,
            'Solo debe estar visible ' + panelId);
        }
      }
    }

    // PO: listado de recorridos disponible mediante el Excel procesado.
    await selectMode(page,'po');
    await page.waitForFunction(() => document.querySelectorAll('#poOptions option').length > 0,{},{timeout:30000});
    const poCode=await page.locator('#poOptions option').first().getAttribute('value');
    await page.locator('#poRoute').fill(poCode);
    await page.locator('#poSearch').click();
    await page.waitForFunction(() => document.querySelector('#poResults .results-heading')!==null,{},{timeout:15000});

    const combined=await page.evaluate(()=>combinePoDepartures([['06:00','05:30'],['23:00',null]],[['00:00','01:00'],['05:00','00:30']]));
    assert.deepEqual(combined,[['00:00','00:30'],['05:00','01:00'],['06:00','05:30'],['23:00',null]]);
    assert.equal(await page.locator('#poResults table').count(),await page.locator('#poResults .results-heading').count());
    const poDays=await page.evaluate(()=>['2026-12-08','2026-12-09','2026-12-12','2026-12-13','2027-03-26'].map(d=>poDayInfo(d).day));
    assert.deepEqual(poDays,['Domingo y Festivos','Laboral','Sábado','Domingo y Festivos','Domingo y Festivos']);
    assert.ok((await page.locator('#poResults').textContent()).includes('Fecha de consulta:'));
    // Los destinos del GTFS deben estar presentes y visibles en la tabla PO.
    await page.waitForFunction(() => poDestinations !== null, undefined, { timeout: 90000 });
    const poMapping=await page.evaluate(() => ({
      count:Object.keys(poDestinations).length,
      route106:poDestinations['106']
    }));
    assert.ok(poMapping.count>0,'El GTFS debe aportar destinos de recorridos');
    assert.ok(poMapping.route106?.['0']?.length>0,
      'El recorrido 106 debe tener al menos un destino GTFS de ida');
    assert.ok(poMapping.route106?.['1']?.length>0,
      'El recorrido 106 debe tener al menos un destino GTFS de retorno');
    await page.locator('#poRoute').fill('106');
    await page.locator('#poSearch').click();
    await page.waitForFunction(() => document.querySelectorAll('#poResults th .po-destination').length === 2,
      undefined, { timeout: 15000 });
    const displayedDestinations=await page.locator('#poResults th .po-destination').allTextContents();
    assert.deepEqual(displayedDestinations,
      [poMapping.route106['0'],poMapping.route106['1']].map(destinations=>'Hacia '+destinations.join(' / ')));
    // PO: un TS explícito recupera los mismos destinos y salidas que el recorrido.
    const result = page.locator('#poResults');
    const poTs = await page.evaluate(() => poRoutes.find(r => r.route === '106')?.ts);
    assert.ok(poTs, 'El recorrido 106 debe tener Código TS en el PO de prueba');
    assert.equal(await page.locator('#poOptions option[value="T'+poTs+'"]').count(), 1);
    const byRoute = await result.innerHTML();
    const routeSenses = await page.locator('#poSense option').allTextContents();
    await page.locator('#poRoute').fill('TS '+poTs);
    assert.equal(await result.innerHTML(),byRoute);
    assert.deepEqual(await page.locator('#poSense option').allTextContents(),routeSenses);
    await page.locator('#poRoute').fill('T'+poTs);
    assert.equal(await result.innerHTML(),byRoute);
    assert.deepEqual(await page.locator('#poSense option').allTextContents(),routeSenses);
    await page.locator('#poRoute').fill('TS 999999999999');
    assert.match(await result.textContent(),/Recorrido o Código TS no encontrado/);
    // Próximas Llegadas: consulta real contra el GTFS integrado.
    await selectMode(page,'arrivals');
    await page.locator('#arrivalMode').selectOption('metro');
    await page.locator('#arrivalQuery').fill('Inés de Suárez');
    await page.locator('#searchArrivals').click();
    await page.waitForFunction(() =>
      document.getElementById('arrivalStatus').textContent.includes('Horario programado consultado'),
      undefined, { timeout: 20000 }
    );

    const directionSelect=page.locator('#arrivalDirection');
    assert.ok(await directionSelect.locator('option').count()>1);
    const selectedDirection=await directionSelect.locator('option').nth(1).getAttribute('value');
    await directionSelect.selectOption(selectedDirection);
    assert.equal(await directionSelect.inputValue(),selectedDirection);
    const expectedDirection=JSON.parse(selectedDirection)[1];
    for(const cell of await page.locator('#arrivalResults tbody tr td:nth-child(2)').allTextContents())assert.equal(cell,expectedDirection);
    await page.locator('#refreshArrivals').click();
    assert.equal(await directionSelect.inputValue(),selectedDirection);
    await directionSelect.selectOption('');
    // En móvil, Próximas Llegadas debe caber sin desplazamiento horizontal.
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.locator('#arrivalsPanel .panel-heading').evaluate(el=>el.scrollWidth<=el.clientWidth),'Mobile heading must fit');
    // La etiqueta redundante fue retirada; la explicación de fuentes es ampliable.
    assert.equal(await page.locator('#arrivalsPanel .panel-heading .source-chip').count(), 0);
    await method.locator('summary').click();
    assert.ok(await method.locator('p').isVisible());
    assert.match(await page.locator('#arrivalsPanel .method-note').innerText(), /RED.*GTFS.*EFE/s);
    assert.match(await page.locator('#arrivalsPanel .method-note').innerText(), /no representan la ubicación ni el retraso real/);
    await method.locator('summary').click();
    const arrivalsTable = page.locator('#arrivalResults .arrivals-table');
    // Fuera del horario operativo es correcto mostrar "No quedan salidas" sin tabla.
    const tableCount=await arrivalsTable.count();
    if(tableCount){
      assert.equal(await arrivalsTable.locator('thead th').count(), 4);
      for(let column=0;column<4;column++){
        assert.equal(await arrivalsTable.locator('thead th').nth(column).isVisible(),true,
          'Todas las columnas (línea, destino, salida y cuenta regresiva) deben verse en móvil');
      }
      assert.ok(await arrivalsTable.evaluate(el=>el.scrollWidth<=el.clientWidth),
        'La tabla de llegadas no debe desbordarse horizontalmente en móvil');
      assert.ok(await page.locator('#arrivalResults .last-table-wrap').evaluate(el=>el.scrollWidth<=el.clientWidth),
        'El contenedor de Próximas Llegadas no debe requerir arrastre horizontal');
    }else{
      assert.match(await page.locator('#arrivalResults').innerText(),
        /No quedan salidas programadas para (hoy|este sentido)/,
        'Sin trenes disponibles debe mostrarse el aviso correspondiente');
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),
      'La página completa no debe desbordarse horizontalmente en móvil');
    await page.setViewportSize({ width: 1280, height: 900 });

    await selectMode(page,'planner');
    const plannerLabel = await page.locator('.mode-button[data-mode="planner"]').evaluate(button =>
      button.querySelector('.mode-label').textContent.trim());
    assert.equal(plannerLabel,'Planificador');
    assert.equal(await page.getByRole('button',{name:'Planificador Metro y Trenes'}).count(),1);
    assert.ok(await page.evaluate(()=>{
      const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Santiago',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
      const now=Date.now(),value=document.getElementById('plannerTime').value;
      return [fmt.format(new Date(now)),fmt.format(new Date(now-60000))].includes(value);
    }));
    await page.locator('#plannerTime').fill('12:34');
    await selectMode(page,'arrivals');
    await selectMode(page,'planner');
    assert.equal(await page.locator('#plannerTime').inputValue(),'12:34');
    // Planificador: calcula una ruta entre dos estaciones conocidas.
    await selectMode(page,'planner');
    await page.locator('#originInput').fill('Los Héroes');
    await page.locator('#destinationInput').fill('Inés de Suárez');
    await page.locator('#plannerTime').fill('12:00');
    await page.locator('#searchRoute').click();
    await page.waitForFunction(() => {
      const text = document.getElementById('plannerResults').textContent;
      return text && !text.includes('Tu recorrido aparecerá aquí');
    }, undefined, { timeout: 30000 });

    // Primeros/últimos trenes: solicita servicios desde una estación real.
    await selectMode(page,'last');
    await page.locator('#lastStationInput').fill('Los Héroes');
    await page.locator('#trainDepartureMode').selectOption('first');
    await page.locator('#showLastTrains').click();
    await page.waitForFunction(() => {
      const text = document.getElementById('lastTrainResults').textContent;
      return text && !text.includes('Selecciona una estación');
    }, undefined, { timeout: 20000 });

    // Buses: espera la carga de datos comprimidos y filtra un servicio.
    await selectMode(page,'bus');
    await page.waitForFunction(() => {
      const text = document.getElementById('busResults').textContent;
      return text && !text.includes('Cargando horarios de buses');
    }, undefined, { timeout: 30000 });
    await page.locator('#busSearchInput').fill('506');
    await page.waitForTimeout(500);
    assert.ok((await page.locator('#busResults').textContent()).length > 0);
    const busTable = page.locator('#busResults .bus-table');
    await busTable.waitFor({state:'visible'});
    for (const width of [360, 390, 412]) {
      await page.setViewportSize({width,height:844});
      for (const mode of ['first','last']) {
        await page.locator('#busDepartureMode').selectOption(mode);
        await busTable.waitFor({state:'visible'});
        assert.equal(await busTable.locator('thead th:visible').count(),5,'Las cinco columnas de buses deben estar visibles');
        assert.ok(await busTable.evaluate(el => el.scrollWidth <= el.clientWidth),'La tabla de buses debe caber en móvil');
        assert.ok(await page.locator('#busResults .bus-table-wrap').evaluate(el => el.scrollWidth <= el.clientWidth),'La tabla de buses no debe requerir arrastre horizontal');
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),'La página de buses no debe desbordarse');
      }
    }
    await page.setViewportSize({width:1280,height:900});

    // Excel Metro y RED: conservar todas las columnas renderizadas sin arrastre.
    async function assertExcelFits(selector, label) {
      const table = page.locator(selector+' > table');
      await table.waitFor({state:'visible',timeout:90000});
      assert.ok(await table.evaluate(el => el.scrollWidth <= el.clientWidth),label+' debe caber en móvil');
      assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth),label+' no debe requerir arrastre horizontal');
      assert.ok(await table.evaluate(el => [...el.querySelectorAll('tr:not([hidden]) td')].every(td => getComputedStyle(td).display !== 'none')),label+' debe conservar las celdas visibles');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),label+' no debe desbordar la página');
    }
    for (const width of [360,390,412]) {
      await page.setViewportSize({width,height:844});
      await selectMode(page,'sheets');
      await page.locator('#tableWrap > table').waitFor({state:'visible',timeout:90000});
      const sheets = await page.locator('#sheetSelect option').evaluateAll(options => options.map(o=>o.value));
      for (const sheet of sheets) {
        await page.locator('#sheetSelect').selectOption(sheet);
        await assertExcelFits('#tableWrap','Excel Metro hoja '+sheet);
      }
      await selectMode(page,'redts');
      await page.locator('#redtsTableWrap > table').waitFor({state:'visible',timeout:90000});
      for (const day of ['auto','todos','laboral','sabado','domingo']) {
        await page.locator('#redtsDaySelect').selectOption(day);
        await assertExcelFits('#redtsTableWrap','Excel RED '+day);
      }
    }
    await page.setViewportSize({width:1280,height:900});

    // La cabecera es la única h1. Mantener todas las consultas, incluso a
    // 320 px, y acercar el formulario principal al primer viewport.
    for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
      const context = await browser.newContext({
        viewport: { width, height: width <= 430 ? 844 : 900 },
        timezoneId: 'America/Santiago', serviceWorkers: 'block'
      });
      try {
        await context.route('**/*', route =>
          route.request().url().startsWith('http://127.0.0.1:4173/') ? route.continue() : route.abort());
        const layout = await context.newPage();
        await layout.clock.install({time: new Date('2026-12-18T17:35:00Z')});
        await layout.goto('http://127.0.0.1:4173/', {waitUntil:'domcontentloaded'});
        assert.equal(await layout.getByRole('heading', {level:1}).count(), 1);
        assert.equal(await layout.locator('h1').innerText(), 'Horarios de Buses y Trenes en Santiago');
        assert.equal(await layout.locator('.mode-switch .mode-button').count(), 9);
        assert.equal(await layout.locator('.panel-heading .eyebrow').count(), 0);
        const dimensions = await layout.evaluate(() => {
          const query = document.getElementById('searchArrivals').getBoundingClientRect();
          return {top:query.top,bottom:query.bottom,viewport:innerHeight,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
        });
        assert.ok(dimensions.overflow <= 1, 'Desbordamiento del documento: '+width);
        assert.ok(dimensions.bottom <= dimensions.viewport + (width===320 ? 8 : 0),
          'La consulta RED debe quedar visible en el viewport: '+JSON.stringify({width,...dimensions}));
        for (const mode of ['arrivals','daily','po','planner','last','bus','sheets','redts','avisos']) {
          await selectMode(layout,mode);
          assert.equal(await layout.locator('#'+mode+'Panel').isVisible(), true);
          assert.equal(await layout.locator('.mode-button[aria-pressed="true"]').count(), 1);
          for (const chip of await layout.locator('#'+mode+'Panel .panel-heading .source-chip:visible').all()) {
            assert.ok(await chip.evaluate(el=>el.getBoundingClientRect().right<=el.closest('.panel-heading').getBoundingClientRect().right+1),
              'La etiqueta de fuente continúa dentro de su panel: '+mode+' '+width);
          }
          if (mode==='planner' && width<=430) {
            const form=await layout.evaluate(()=>({
              origin:document.querySelector('#originInput').getBoundingClientRect().toJSON(),
              destination:document.querySelector('#destinationInput').getBoundingClientRect().toJSON(),
              geo:document.querySelector('#locatePlanner').getBoundingClientRect().toJSON(),
              geoOverflow:document.querySelector('#locatePlanner').scrollWidth-document.querySelector('#locatePlanner').clientWidth
            }));
            assert.ok(form.geoOverflow<=1,'El botón de ubicación no debe recortarse');
            if(width<=375) assert.ok(form.destination.top>form.origin.bottom,'El destino se apila en pantallas muy angostas');
            else assert.ok(Math.abs(form.destination.top-form.origin.top)<=1,'Origen y destino quedan alineados');
          }
        }
        console.log('Jerarquía '+width+'px: '+JSON.stringify(dimensions));
      } finally {
        await context.close();
      }
    }

    // Próximas Llegadas debe programar su actualización automática cada 60 segundos.
    assert.ok(await page.evaluate(() => window.__intervalDelays.includes(60 * 1000)),
      'Próximas Llegadas debe actualizarse automáticamente cada 60 segundos');
    assert.equal(await page.evaluate(() => window.__intervalDelays.includes(60 * 60 * 1000)), false,
      'No debe existir una recarga automática de página cada 60 minutos');

    assert.deepEqual(pageErrors, [], 'La aplicación no debe producir errores JavaScript');
    console.log('browser-smoke: navegación, planificador, llegadas, trenes y buses OK');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
