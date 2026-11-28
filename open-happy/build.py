import json, pathlib
root = pathlib.Path('/home/claude/hx')
HEAD = ('<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n'
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;600;800&family=Noto+Sans+TC:wght@400;500;700;900&display=swap">')

def A(n): return 'assets/' + n + '.jpg'

data = {
 "brand": {"name": "開喜商行", "sub": "九田園農莊"},
 "announcement": {"show": False, "text": ""},
 "hero": {"tags": ["苗栗大湖", "產地自種自銷", "當日採收出貨"], "title1": "高接梨，", "title2": "從這棵樹到你家。",
          "intro": "開喜商行是九田園農莊的出貨門面。果園在苗栗縣大湖鄉，套袋、疏果、測糖、分級、裝箱都在同一座園子裡做完，當日採收、當日出貨。",
          "image": A("hero-orchard"), "imageAlt": "九田園農莊果園裡結實的高接梨"},
 "stats": [{"value": "6–11月", "label": "水梨產季"}, {"value": "5 種", "label": "水梨品種"}, {"value": "雙層", "label": "黃金袋牛皮套袋"}, {"value": "逐批", "label": "糖度計測甜度"}],
 "products": [
  {"name": "寶島甘露梨", "desc": "果粒大、肉質細，蜜味明顯，是禮盒的主力品項。", "season": "7–8月", "tag": "accent", "image": A("pear-fat"), "noImageText": "", "visible": True},
  {"name": "日本青龍梨", "desc": "皮薄、口感清脆，汁水足，吃起來俐落。", "season": "7–8月", "tag": "accent", "image": A("pear-pair-sun"), "noImageText": "", "visible": True},
  {"name": "豐水梨", "desc": "甜度高、汁多，產季最早，開季的第一批梨。", "season": "6–7月", "tag": "accent", "image": A("pear-pair-close"), "noImageText": "", "visible": True},
  {"name": "新興梨", "desc": "口感脆實、耐放，適合一次多買、慢慢吃。", "season": "9–10月", "tag": "accent", "image": A("tree-bags"), "noImageText": "", "visible": True},
  {"name": "秋水梨", "desc": "產季尾聲的梨，風味濃，熟度掌握得剛好才採。", "season": "10–11月", "tag": "accent", "image": A("harvest-hands"), "noImageText": "", "visible": True},
  {"name": "季節農產", "desc": "甜柿、椪柑、桶柑、草莓。數量依當年收成，開賣前公告。", "season": "10–4月", "tag": "neutral", "image": "", "noImageText": "大湖的其他季節\n也有東西可以出", "visible": True}],
 "calendar": {"note": "實際採收依當年氣候前後調整，開賣前會先通知。", "rows": [
  {"month": "6–7月", "items": "豐水梨", "note": "開季第一批", "active": False},
  {"month": "7–8月", "items": "寶島甘露梨、日本青龍梨", "note": "禮盒主力", "active": False},
  {"month": "9–10月", "items": "新興梨", "note": "耐放，適合多買", "active": False},
  {"month": "10–11月", "items": "秋水梨、甜柿", "note": "產季尾聲", "active": False},
  {"month": "12–1月", "items": "椪柑、桶柑", "note": "數量依收成", "active": False},
  {"month": "12–4月", "items": "草莓", "note": "大湖季節品項", "active": False}]},
 "shopShowPrices": False,
 "shopFootnote": "＊商品規格與價格待商行確認後補上。",
 "shop": [
  {"name": "經典禮盒", "desc": "6 顆裝，可選寶島甘露梨或日本青龍梨，逐顆套網、提把紙盒。", "price": "", "image": A("giftbox-classic"), "category": "禮盒", "spec": "6 顆裝", "status": "available", "visible": True},
  {"name": "寶島甘露梨禮盒", "desc": "2 顆裝經典款，探病、伴手、小份量送禮都合適。", "price": "", "image": A("giftbox-2"), "category": "禮盒", "spec": "2 顆裝", "status": "available", "visible": True},
  {"name": "家庭號箱裝", "desc": "自家吃的規格，不走禮盒包裝，同一批梨、同一套分級。", "price": "", "image": A("pear-pair-close"), "category": "整箱", "spec": "", "status": "available", "visible": True}],
 "steps": [
  {"title": "疏果與剪枝", "desc": "一枝上留幾顆，留下來的才有空間長大。全程人工。", "image": A("family-work")},
  {"title": "黃金袋雙層套袋", "desc": "牛皮＋牛皮、一尺二加大袋，一顆一袋手工包起來，果皮才乾淨細緻。", "image": A("tree-bags")},
  {"title": "測糖度才採", "desc": "以糖度計逐批量測，甜度到了才剪下來。", "image": A("brix")},
  {"title": "當日採收、當日出貨", "desc": "分級、套網、裝箱在園裡完成，不進冷藏庫轉手。", "image": A("harvest-hands")}],
 "story": {
  "paragraphs": ["園子裡每棵樹都掛了一塊木牌，蓋著開喜商行的圓印，寫上「福到」、「福多」。梨採下來之前，會先送到徐媽媽手上。",
                 "她是農莊的「超級試吃員」，一甲子的資歷。徐爸爸、園裡的工班、還有從小吃梨長大的黑豆，各有一頂皇冠。",
                 "出貨之外也接產地參訪，園裡自己採、自己包，順便吃一顆。"],
  "image": A("taster-mom"), "imageAlt": "超級試吃員徐媽媽，一甲子的資歷",
  "gallery": [
   {"image": A("tag-fudao"), "caption": "每棵樹一塊木牌：福到、福多"},
   {"image": A("tasters-collage"), "caption": "超級試吃員，全員到齊"},
   {"image": A("dog-heidou"), "caption": "黑豆，從小吃到大"},
   {"image": A("group-visit"), "caption": "產地參訪，自己採自己包"}]},
 "photos": [
  {"image": A("farmer-branch"), "alt": "果農在樹下扶著結果的枝條"},
  {"image": A("pear-pair-sun"), "alt": "逆光下的兩顆水梨"},
  {"image": A("tree-bags"), "alt": "整棵樹掛滿黃金袋"},
  {"image": A("family-work"), "alt": "一家人在園裡工作"},
  {"image": A("pear-fat"), "alt": "枝上的胖胖梨"},
  {"image": A("harvest-hands"), "alt": "採收時剪下套袋的梨"},
  {"image": A("hero-orchard"), "alt": "棚架下成串的水梨"},
  {"image": A("tag-fudao"), "alt": "手拿福到木牌"}],
 "shipping": [
  {"title": "訂購方式", "body": "以 LINE 或電話下單。告知品項、規格、數量、收件資訊與希望到貨日，我們回覆可出貨的日期。"},
  {"title": "出貨與運費", "body": "產季期間採收後隔日出貨，宅配約 1–2 日到貨。宅配方式與運費待商行確認後補上。"},
  {"title": "付款", "body": "付款方式（匯款、貨到付款等）待商行確認後補上。"},
  {"title": "收到後", "body": "拆箱請先檢查果況，若有碰傷請拍照告知，當批處理。梨建議冷藏保存，趁脆吃。"}],
 "contact": {"phone": "", "line": "", "address": "苗栗縣大湖鄉", "mapQuery": "九田園農莊 苗栗縣大湖鄉", "hours": ""},
 "footer": {"left": "開喜商行 ｜ 九田園農莊 ｜ 苗栗大湖", "right": "照片為果園實拍"}
}

css = (root / 'style.css').read_text(encoding='utf-8')
js = (root / 'app.js').read_text(encoding='utf-8').replace('__HEAD__', json.dumps(HEAD, ensure_ascii=False))
assert '</script' not in js.lower().replace("'<' + '/script>", '')
dj = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c')
html = ('<!DOCTYPE html>\n<html lang="zh-Hant">\n<head>\n' + HEAD + '\n<title>開喜商行 × 九田園農莊｜苗栗大湖水梨</title>\n<style id="app-style">' + css +
        '</style>\n</head>\n<body>\n<div id="site"></div>\n<div id="admin" hidden></div>\n<div id="toast" class="toast" role="status" aria-live="polite"></div>\n'
        '<script id="site-data" type="application/json">' + dj + '</script>\n<script id="app-code">' + js + '</script>\n</body>\n</html>')
(root / 'index.html').write_text(html, encoding='utf-8')
print(len(html))
