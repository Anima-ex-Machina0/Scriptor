"use strict";

const latinLetters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const templateMarks = "0123456789.,!?—:;()";
const graphemes = new Intl.Segmenter(undefined, {granularity: "grapheme"});
const wordSegments = new Intl.Segmenter(undefined, {granularity: "word"});
const greek = "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ";
const polytonicGreek = Array.from({length: 256}, (_, i) => String.fromCodePoint(0x1f00 + i))
    .filter(char => /^\p{L}$/u.test(char) && /\p{Script=Greek}/u.test(char)).join("");
const vietnameseTones = Array.from("AĂÂEÊIOÔƠUƯY").flatMap(letter =>
    Array.from("̣̀́̃̉", tone => (letter + tone).normalize("NFC"))).join("");
const kana = "ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわをんゔ";
const katakana = Array.from(kana, char => String.fromCodePoint(char.codePointAt(0) + 0x60)).join("");
const arabic = "ا أ إ آ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي ى ة ء ؤ ئ";
const devanagari = "अ आ इ ई उ ऊ ऋ ए ऐ ओ औ अं अः क ख ग घ ङ च छ ज झ ञ ट ठ ड ढ ण त थ द ध न प फ ब भ म य र ल व श ष स ह क्ष त्र ज्ञ श्र का कि की कु कू कृ के कै को कौ";

const sampleLanguages = new Map([
    ["ru", "Русский", "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"],
    ["uk", "Українська", "АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ"],
    ["en", "English", latinLetters],
    ["de", "Deutsch", latinLetters + "ÄÖÜẞ"],
    ["fr", "Français", latinLetters + "ÀÂÄÆÇÉÈÊËÎÏÔŒÙÛÜŸ"],
    ["es", "Español", latinLetters + "ÁÉÍÑÓÚÜ", "¿¡"],
    ["pl", "Polski", latinLetters + "ĄĆĘŁŃÓŚŹŻ"],
    ["la", "Latina · Латынь", latinLetters + "ĀĒĪŌŪȲÆŒ"],
    ["grc", "Ἑλληνική · Древнегреческий", greek + "ΪΫ", "ς" + polytonicGreek],
    ["el", "Ελληνικά", greek + "ΆΈΉΊΌΎΏΪΫ", "ςΐΰ"],
    ["pt", "Português", latinLetters + "ÀÁÂÃÇÉÊÍÓÔÕÚÜ"],
    ["it", "Italiano", latinLetters + "ÀÈÉÌÒÓÙ"],
    ["nl", "Nederlands", latinLetters + "ÀÁÂÄÈÉÊËÍÏÓÖÚÜ"],
    ["ca", "Català", latinLetters + "ÀÇÈÉÍÏÒÓÚÜ", "·"],
    ["cs", "Čeština", latinLetters + "ÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ"],
    ["sk", "Slovenčina", latinLetters + "ÁÄČĎÉÍĹĽŇÓÔŔŠŤÚÝŽ"],
    ["hu", "Magyar", latinLetters + "ÁÉÍÓÖŐÚÜŰ"],
    ["ro", "Română", latinLetters + "ĂÂÎȘȚ"],
    ["sv", "Svenska", latinLetters + "ÅÄÖ"],
    ["da", "Dansk", latinLetters + "ÆØÅ"],
    ["no", "Norsk", latinLetters + "ÆØÅ"],
    ["fi", "Suomi", latinLetters + "ÅÄÖŠŽ"],
    ["is", "Íslenska", latinLetters + "ÁÐÉÍÓÚÝÞÆÖ"],
    ["et", "Eesti", latinLetters + "ÕÄÖÜŠŽ"],
    ["lv", "Latviešu", latinLetters + "ĀČĒĢĪĶĻŅŠŪŽ"],
    ["lt", "Lietuvių", latinLetters + "ĄČĘĖĮŠŲŪŽ"],
    ["hr", "Hrvatski", latinLetters + "ČĆĐŠŽ"],
    ["sl", "Slovenščina", latinLetters + "ČŠŽ"],
    ["sq", "Shqip", latinLetters + "ÇË"],
    ["sr", "Српски", "АБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ"],
    ["bg", "Български", "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЬЮЯ"],
    ["be", "Беларуская", "АБВГДЕЁЖЗІЙКЛМНОПРСТУЎФХЦЧШЫЬЭЮЯ", "’"],
    ["kk", "Қазақша", "АӘБВГҒДЕЁЖЗИЙКҚЛМНҢОӨПРСТУҰҮФХҺЦЧШЩЪЫІЬЭЮЯ"],
    ["ky", "Кыргызча", "АБВГДЕЁЖЗИЙКЛМНҢОӨПРСТУҮФХЦЧШЩЪЫЬЭЮЯ"],
    ["mn", "Монгол · кириллица", "АБВГДЕЁЖЗИЙКЛМНОӨПРСТУҮФХЦЧШЩЪЫЬЭЮЯ"],
    ["tr", "Türkçe", "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ"],
    ["az", "Azərbaycanca", "ABCÇDEƏFGĞHXIİJKQLMNOÖPRSŞTUÜVYZ"],
    ["uz", "Oʻzbekcha", latinLetters, "ʻ‘"],
    ["vi", "Tiếng Việt", latinLetters + "ĂÂĐÊÔƠƯ" + vietnameseTones],
    ["id", "Bahasa Indonesia", latinLetters],
    ["ms", "Bahasa Melayu", latinLetters],
    ["fil", "Filipino", latinLetters + "Ñ"],
    ["sw", "Kiswahili", latinLetters],
    ["af", "Afrikaans", latinLetters + "ÁÈÉÊËÎÏÔÛÜ"],
    ["ha", "Hausa", latinLetters + "ƁƊƘƳ"],
    ["yo", "Yorùbá", latinLetters + "ẸỌṢ", "ÀÁÈÉÌÍÒÓÙÚŃǸẸ́Ẹ̀Ọ́Ọ̀ẹ́ẹ̀ọ́ọ̀Ḿḿ"],
    ["am", "አማርኛ", "", "ሀሁሂሃሄህሆለሉሊላሌልሎሐሑሒሓሔሕሖመሙሚማሜምሞሠሡሢሣሤሥሦረሩሪራሬርሮሰሱሲሳሴስሶሸሹሺሻሼሽሾቀቁቂቃቄቅቆበቡቢባቤብቦተቱቲታቴትቶነኑኒናኔንኖአኡኢኣኤእኦከኩኪካኬክኮወዉዊዋዌውዎዘዙዚዛዜዝዞየዩዪያዬይዮደዱዲዳዴድዶገጉጊጋጌግጎጠጡጢጣጤጥጦፈፉፊፋፌፍፎ።"],
    ["hy", "Հայերեն", "ԱԲԳԴԵԶԷԸԹԺԻԼԽԾԿՀՁՂՃՄՅՆՇՈՉՊՋՌՍՎՏՐՑՒՓՔՕՖ", "և։"],
    ["ka", "ქართული", "", "აბგდევზთიკლმნოპჟრსტუფქღყშჩცძწჭხჯჰ"],
    ["he", "עברית", "", "אבגדהוזחטיךכלםמןנסעףפץצקרשת"],
    ["ar", "العربية", "", "", arabic + " لا في من على إلى هذا هذه مع عن نعم مرحبا السلام عليكم ٠ ١ ٢ ٣ ٤ ٥ ٦ ٧ ٨ ٩ ، ؛ ؟"],
    ["fa", "فارسی", "", "", arabic + " پ چ ژ گ ی ک سلام از در برای این که به شما ۰ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ ، ؛ ؟"],
    ["ur", "اردو", "", "", arabic + " پ ٹ چ ڈ ڑ ژ ک گ ں ھ ہ ے ی سلام اردو آپ ہے ہیں میں کا کو ۰ ۱ ۲ ۳ ۴ ۵ ۶ ۷ ۸ ۹ ، ؛ ؟"],
    ["hi", "हिन्दी", "", "", devanagari + " ० १ २ ३ ४ ५ ६ ७ ८ ९ ।"],
    ["mr", "मराठी", "", "", devanagari + " ळ ॲ ऑ ० १ २ ३ ४ ५ ६ ७ ८ ९ ।"],
    ["ne", "नेपाली", "", "", devanagari + " ० १ २ ३ ४ ५ ६ ७ ८ ९ ।"],
    ["bn", "বাংলা", "", "", "অ আ ই ঈ উ ঊ ঋ এ ঐ ও ঔ ক খ গ ঘ ঙ চ ছ জ ঝ ঞ ট ঠ ড ঢ ণ ত থ দ ধ ন প ফ ব ভ ম য র ল শ ষ স হ ড় ঢ় য় ৎ ক্ষ জ্ঞ ০ ১ ২ ৩ ৪ ৫ ৬ ৭ ৮ ৯ ।"],
    ["pa", "ਪੰਜਾਬੀ · ਗੁਰਮੁਖੀ", "", "", "ੳ ਅ ੲ ਸ ਹ ਕ ਖ ਗ ਘ ਙ ਚ ਛ ਜ ਝ ਞ ਟ ਠ ਡ ਢ ਣ ਤ ਥ ਦ ਧ ਨ ਪ ਫ ਬ ਭ ਮ ਯ ਰ ਲ ਵ ੜ ਸ਼ ਖ਼ ਗ਼ ਜ਼ ਫ਼ ਲ਼ ਆ ਇ ਈ ਉ ਊ ਏ ਐ ਓ ਔ ੦ ੧ ੨ ੩ ੪ ੫ ੬ ੭ ੮ ੯"],
    ["gu", "ગુજરાતી", "", "", "અ આ ઇ ઈ ઉ ઊ ઋ એ ઐ ઓ ઔ ક ખ ગ ઘ ઙ ચ છ જ ઝ ઞ ટ ઠ ડ ઢ ણ ત થ દ ધ ન પ ફ બ ભ મ ય ર લ વ શ ષ સ હ ળ ક્ષ જ્ઞ ૦ ૧ ૨ ૩ ૪ ૫ ૬ ૭ ૮ ૯"],
    ["ta", "தமிழ்", "", "", "அ ஆ இ ஈ உ ஊ எ ஏ ஐ ஒ ஓ ஔ ஃ க ங ச ஞ ட ண த ந ப ம ய ர ல வ ழ ள ற ன ஜ ஷ ஸ ஹ கா கி கீ கு கூ கெ கே கை கொ கோ கௌ க் ௦ ௧ ௨ ௩ ௪ ௫ ௬ ௭ ௮ ௯"],
    ["te", "తెలుగు", "", "", "అ ఆ ఇ ఈ ఉ ఊ ఋ ఎ ఏ ఐ ఒ ఓ ఔ క ఖ గ ఘ ఙ చ ఛ జ ఝ ఞ ట ఠ డ ఢ ణ త థ ద ధ న ప ఫ బ భ మ య ర ల వ శ ష స హ ళ క్ష ఱ ౦ ౧ ౨ ౩ ౪ ౫ ౬ ౭ ౮ ౯"],
    ["kn", "ಕನ್ನಡ", "", "", "ಅ ಆ ಇ ಈ ಉ ಊ ಋ ಎ ಏ ಐ ಒ ಓ ಔ ಕ ಖ ಗ ಘ ಙ ಚ ಛ ಜ ಝ ಞ ಟ ಠ ಡ ಢ ಣ ತ ಥ ದ ಧ ನ ಪ ಫ ಬ ಭ ಮ ಯ ರ ಲ ವ ಶ ಷ ಸ ಹ ಳ ಕ್ಷ ಜ್ಞ ೦ ೧ ೨ ೩ ೪ ೫ ೬ ೭ ೮ ೯"],
    ["ml", "മലയാളം", "", "", "അ ആ ഇ ഈ ഉ ഊ ഋ എ ഏ ഐ ഒ ഓ ഔ ക ഖ ഗ ഘ ങ ച ഛ ജ ഝ ഞ ട ഠ ഡ ഢ ണ ത ഥ ദ ധ ന പ ഫ ബ ഭ മ യ ര ല വ ശ ഷ സ ഹ ള ഴ റ ൺ ൻ ർ ൽ ൾ ൦ ൧ ൨ ൩ ൪ ൫ ൬ ൭ ൮ ൯"],
    ["si", "සිංහල", "", "", "අ ආ ඇ ඈ ඉ ඊ උ ඌ ඍ එ ඒ ඓ ඔ ඕ ඖ ක ඛ ග ඝ ඞ ච ඡ ජ ඣ ඤ ට ඨ ඩ ඪ ණ ත ථ ද ධ න ප ඵ බ භ ම ය ර ල ව ශ ෂ ස හ ළ ෆ"],
    ["th", "ไทย", "", "กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรฤลฦวศษสหฬอฮะาำเแโใไ๐๑๒๓๔๕๖๗๘๙", "กิ กี กึ กื กุ กู กั ก่ ก้ ก๊ ก๋ ก์"],
    ["lo", "ລາວ", "", "ກຂຄງຈສຊຍດຕຖທນບປຜຝພຟມຢຣລວຫອຮະາຳເແໂໃໄ໐໑໒໓໔໕໖໗໘໙"],
    ["km", "ខ្មែរ", "", "កខគឃងចឆជឈញដឋឌឍណតថទធនបផពភមយរលវឝឞសហឡអឥឦឧឪឯឰឱឳ០១២៣៤៥៦៧៨៩"],
    ["my", "မြန်မာ", "", "", "က ခ ဂ ဃ င စ ဆ ဇ ဈ ည ဋ ဌ ဍ ဎ ဏ တ ထ ဒ ဓ န ပ ဖ ဗ ဘ မ ယ ရ လ ဝ သ ဟ ဠ အ ၀ ၁ ၂ ၃ ၄ ၅ ၆ ၇ ၈ ၉"],
    ["zh-Hans", "中文 · 简体", "", "的一是在不了有人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开，。！？、；：“”（）"],
    ["zh-Hant", "中文 · 繁體", "", "的一是在不了有人這中大為上個國我以要他時來用們生到作地於出就分對成會可主發年動同工也能下過子說產種面而方後多定行學法所民得經之進著等部度家電力裡如水化高自二理起小物現實加量都兩體制機當使點從業本去把性好應開，。！？、；：「」（）"],
    ["ja", "日本語", "", kana + katakana + "日一国人年大十中本長出三時行見月分後前生五間上東四今金九入学高円子外八六下来気小七山話女北午百書先名川千水男西電校語文日本、。！？「」ー"],
    ["ko", "한국어", "", "가각간감갑강같개거건것게결경계고공과관광교구국군권그근글금기길김까나날남내너는니니다다단달대더데도동되두들디때라래러레려로루를리마만말매머메며면명모목무문미민바박반받발방배백버법보부북분불비사산살상새서석선성세소속수순스시신실심아안알앞애어얼업에여연열영예오와외요용우운원위유으로은을의이인일임입자작장재저전점정제조종주준중지직진차참처청체초최추치카커타터통투트파판퍼프하한할해행허현형호화회후히"],
    ["custom", "Другой язык · свой набор", "", ""]
].map(([id, label, capitals, extra = "", units = ""]) => {
    const lower = id === "tr" || id === "az"
        ? Array.from(capitals, char => char.toLocaleLowerCase(id)).join("") : capitals.toLowerCase();
    const symbols = capitals ? capitals + lower + templateMarks + extra : extra;
    const alphabet = [...new Set(capitals ? Array.from(graphemes.segment(symbols), item => item.segment) : [
        ...Array.from(graphemes.segment(symbols), item => item.segment),
        ...units.split(" ").filter(Boolean), ...templateMarks
    ])];
    return [id, {label, alphabet, capitals: Array.from(graphemes.segment(capitals), item => item.segment),
        columns: 9, rows: Math.ceil(alphabet.length / 9)}];
}));

function handwritingUnits(text) {
    const parts = Array.from(graphemes.segment(text), item => item.segment);
    const arabicLetter = part => /^\p{L}/u.test(part) && /^\p{Script=Arabic}/u.test(part);
    const result = [];
    for (const part of parts) {
        const previous = result.at(-1);
        if (previous && arabicLetter(previous) && (arabicLetter(part) || /^[‌‍]$/u.test(part))) {
            result[result.length - 1] += part;
        } else {
            result.push(part);
        }
    }
    return result;
}

function sampleUnits(text) {
    return [...new Set(handwritingUnits(text.normalize("NFC")).filter(unit => /[\p{L}\p{N}\p{P}\p{S}]/u.test(unit)))];
}

function profileSheets(profile) {
    const language = sampleLanguages.get(profile.language);
    const alphabet = profile.units || language.alphabet;
    const pageCount = Math.ceil(alphabet.length / 108);
    const pageSize = 9 * Math.ceil(alphabet.length / (9 * pageCount));
    return Array.from({length: pageCount}, (_, page) => {
        const signs = alphabet.slice(page * pageSize, (page + 1) * pageSize);
        const columns = Math.min(9, Math.max(2, Math.ceil(signs.length / 2)));
        return {...language, alphabet: signs, columns, rows: Math.ceil(signs.length / columns)};
    });
}

function initialLibrary(sample = []) {
    const profile = {id: "russian-original", name: "Основной", language: "ru", sample};
    return {profiles: [profile], selected: profile.id, active: sample.length ? [profile.id] : []};
}

function unpackLibrary(data) {
    if (!Array.isArray(data?.profiles) || !data.profiles.length || !Array.isArray(data.active)) {
        throw new Error("В копии нет библиотеки почерков.");
    }
    const ids = new Set();
    const profiles = data.profiles.map(profile => {
        const spec = sampleLanguages.get(profile?.language);
        const units = profile?.units;
        const validUnits = units === undefined || (Array.isArray(units) && units.length > 0 && units.length <= 2000 &&
            new Set(units).size === units.length && units.every(unit => typeof unit === "string" &&
                unit.length <= 100 && !/\s/u.test(unit) && /[\p{L}\p{N}\p{P}\p{S}]/u.test(unit)));
        if (!spec || typeof profile.id !== "string" || !profile.id || ids.has(profile.id) ||
            typeof profile.name !== "string" || !profile.name.trim() || !Array.isArray(profile.sample) ||
            !validUnits || profile.sample.length > (units || spec.alphabet).length) {
            throw new Error("Некорректный образец в библиотеке.");
        }
        ids.add(profile.id);
        const chars = new Set();
        for (const entry of profile.sample) {
            if (!Array.isArray(entry) || !(units || spec.alphabet).includes(entry[0]) || chars.has(entry[0]) ||
                typeof entry[1] !== "string" || !/^data:image\/png;base64,[a-z0-9+/]+=*$/iu.test(entry[1]) ||
                !Number.isFinite(entry[2])) {
                throw new Error("Некорректный знак в образце почерка.");
            }
            chars.add(entry[0]);
        }
        return {id: profile.id, name: profile.name.trim().slice(0, 64), language: profile.language,
            units, sample: profile.sample};
    });
    const selected = ids.has(data.selected) ? data.selected : profiles[0].id;
    const active = [];
    const seenActive = new Set();
    for (const id of data.active) {
        if (seenActive.has(id)) continue;
        const profile = profiles.find(item => item.id === id);
        if (!profile?.sample.length) continue;
        seenActive.add(id);
        active.push(profile.id);
    }
    if (!active.length) {
        const firstFilled = profiles.find(profile => profile.sample.length);
        if (firstFilled) active.push(firstFilled.id);
    }
    return {profiles, selected, active};
}

async function decodeLibrary(data) {
    const library = unpackLibrary(data);
    await Promise.all(library.profiles.map(async profile => {
        const glyphs = await Promise.all(profile.sample.map(async ([char, source, bottom]) => {
            const image = new Image();
            image.src = source;
            await image.decode();
            return [char, {image, bottom}];
        }));
        profile.glyphs = new Map(glyphs);
    }));
    return library;
}

function packLibrary(library) {
    return {
        profiles: library.profiles.map(({id, name, language, units, sample}) => ({id, name, language, units, sample})),
        selected: library.selected,
        active: library.active.slice()
    };
}

let libraryDatabase;
function openLibraryDatabase() {
    libraryDatabase ??= new Promise((resolve, reject) => {
        const open = indexedDB.open("scriptor-handwriting", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("library");
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
    });
    return libraryDatabase;
}

async function readProfileLibrary() {
    const db = await openLibraryDatabase();
    return new Promise((resolve, reject) => {
        const read = db.transaction("library").objectStore("library").get("profiles");
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
    });
}

async function writeProfileLibrary(library) {
    const data = packLibrary(library);
    const db = await openLibraryDatabase();
    return new Promise((resolve, reject) => {
        const tx = db.transaction("library", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.objectStore("library").put(data, "profiles");
    });
}
