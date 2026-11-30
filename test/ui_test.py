# Browser test: loads the pages from disk in headless Chrome and runs both modes end to end.
import asyncio, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.environ.get('DOCS', '/home/claude/docx_in')
OUT = os.path.join(ROOT, 'test', 'out')

async def page(b, errs):
    pg = await b.new_page(viewport={'width': 1440, 'height': 960}, accept_downloads=True)
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    return pg

async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        errs = []
        # --- review mode ---
        pg = await page(b, errs)
        await pg.goto(f'file://{ROOT}/index.html')
        await pg.screenshot(path=f'{OUT}/s1_upload.png', full_page=True)
        await pg.set_input_files('#file', f'{DOCS}/d2.docx')
        await pg.wait_for_selector('#stepReview:not([hidden])', timeout=60000)
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=f'{OUT}/s2_review.png')
        for k in ['a', 'a', 'r', 'j', 'a']:
            await pg.keyboard.press(k); await pg.wait_for_timeout(120)
        bulk = pg.locator('[data-bulk="G10"][data-v="0"]')
        if await bulk.count(): await bulk.first.click()
        await pg.screenshot(path=f'{OUT}/s2b_review.png')
        await pg.click('#toFinal')
        await pg.click('#buildBtn')
        await pg.wait_for_selector('#downloads .dl', timeout=120000)
        print('REVIEW:', (await pg.inner_text('#integrity')).split('\n')[0], '|', (await pg.inner_text('#summaryNums')).replace('\n', ' '))
        async with pg.expect_download() as d:
            await pg.click('[data-dl="0"]')
        await (await d.value).save_as(f'{OUT}/ui_tracked.docx')
        await pg.screenshot(path=f'{OUT}/s3_final.png', full_page=True)
        await pg.close()
        # --- fast mode ---
        pg = await page(b, errs)
        await pg.goto(f'file://{ROOT}/index.html')
        await pg.check('input[name=mode][value=fast]')
        await pg.set_input_files('#file', f'{DOCS}/d4.docx')
        await pg.wait_for_selector('#downloads .dl', timeout=120000)
        print('FAST:', (await pg.inner_text('#integrity')).split('\n')[0], '|', (await pg.inner_text('#summaryNums')).replace('\n', ' '))
        await pg.close()
        # --- kelola ---
        pg = await page(b, errs)
        await pg.goto(f'file://{ROOT}/kelola.html')
        await pg.set_input_files('#fTracked', f'{OUT}/d2_tracked.docx')
        await pg.wait_for_selector('#learnOut table', timeout=60000)
        print('KELOLA:', await pg.inner_text('#learnInfo'))
        await pg.fill('#packName', 'Uji Koreksi Editor')
        async with pg.expect_download() as d:
            await pg.click('#savePack')
        await (await d.value).save_as(f'{OUT}/pack.json')
        await pg.screenshot(path=f'{OUT}/s4_kelola.png', full_page=True)
        print('ERRORS:', errs)
        await b.close()

asyncio.run(main())
