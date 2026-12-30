const assert=require('node:assert/strict');
async function chooseTheme(page,choice){
  const toggle=page.locator('#themeToggle'),options=page.locator('#themeOptions');
  if(!(await options.isVisible()))await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  await options.locator('[data-theme-choice="'+choice+'"]').click();
  assert.equal(await page.locator('html').getAttribute('data-theme-preference'),choice);
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.equal(await options.isVisible(),false);
  assert.equal(await options.locator('[aria-pressed=true]').count(),1);
  assert.equal(await options.locator('[aria-pressed=true]').getAttribute('data-theme-choice'),choice);
}
module.exports={chooseTheme};
