# Purchase Request & Approval System — X Real Estate Development

**[English](#english)** · **[العربية](#العربية)**

---

## English

A mobile-first Arabic web system for purchase requests and approvals. It replaces a WhatsApp group and an Excel sheet with one place where every request is recorded, routed by the approval matrix, and traced to a named approver. The company and its data are sample data for the demo.

### Run it

Requires **Node.js 22.13 or newer** (`node -v`).

```bash
cd procurement-system-v2
npm start
```

That one command installs the dependencies and creates the demo data on first start. A ready `.env` is included and holds no secrets.

Open **http://localhost:3000** and sign in:

> **Username:** `test` · **Password:** `test`
>
> An administrator account that sees every request, the dashboard, delegations, suppliers and the audit log.

To try each role, every demo account also uses the password **`test`**:

| Account | Role |
|---|---|
| `nawaf` | Site engineer |
| `bandar` | Project manager |
| `fahd` | CFO |
| `saad` | Finance (CFO's delegate) |
| `ceo` | CEO |
| `deputy` | Deputy CEO (from 300,000, with the CEO) |
| `reem` | Procurement |
| `sara` | Operations |
| `supplier1` | External supplier |

The full account list and step-by-step test scenarios for every role are in [`طريقة_التشغيل.md`](procurement-system-v2/طريقة_التشغيل.md). Open the browser in phone view (F12 → device icon): the app is built for site staff on mobile.

| Command (inside `procurement-system-v2`) | What it does |
|---|---|
| `npm test` | 91 automated tests: approval matrix (old and new), delegation, splits and duplicates, every account and page, projects and users, migration, files, sessions, bad input |
| `npm run analyze` | Re-runs the data analysis on the Excel sheet and the chat |
| `npm run reset` | Stop the server first. Wipes the demo data and starts over |

### Change of 16 November 2026

The approval policy changed: the first limit is now **7,500** instead of 10,000; from **300,000** the **CEO and the deputy CEO together** must approve; and a **fourth project** was added.

- New matrix: under 7,500 the PM; from 7,500 + CFO; from 50,000 + CEO; from 300,000 + CEO **and** deputy CEO, both required, in either order.
- Requests filed before the change keep their saved path. The Excel analysis is still judged by the rules in force on each request's date, so its findings did not change.
- New `deputy` account (deputy CEO). New **Projects** and **Users** pages let the admin add the fourth project, its PM and its engineers without touching code (its name and PM were not given).
- Existing databases are upgraded on start without losing a row. 10 new tests, 91 in total.

Decisions and open questions: [`docs/change-2026-11-16.md`](docs/change-2026-11-16.md).

### Why it exists

The goal is to fix the purchasing process starting from its data: analyse the existing Excel sheet and chat, then build a system that closes the gaps found, with every design decision explained.

What the system is designed around:
- Site staff use only a mobile phone.
- The CFO goes on leave every few months and delegates to a colleague (in the sample data: Fahd to Saad, 20–31 October).
- Some requests are split to stay under approval limits.
- Suppliers will log in later.

### What's inside

| Part | Where |
|---|---|
| Working system | [`procurement-system-v2/`](procurement-system-v2/) |
| Run & test guide (Arabic) | [`procurement-system-v2/طريقة_التشغيل.md`](procurement-system-v2/طريقة_التشغيل.md) |
| Data analysis of the Excel sheet and the chat, reproducible with a script | [`procurement-system-v2/docs/DATA_ANALYSIS.md`](procurement-system-v2/docs/DATA_ANALYSIS.md) |
| Review of an earlier version by another developer, and why it was rebuilt | [`docs/old-system-review.md`](docs/old-system-review.md) |
| Design decisions | [`procurement-system-v2/README.md`](procurement-system-v2/README.md) |
| The 16 November change: what changed and why | [`docs/change-2026-11-16.md`](docs/change-2026-11-16.md) |
| Final design document | [`docs/designs/procurement-system.md`](docs/designs/procurement-system.md) |
| Design draft and review reports | [`docs/review/`](docs/review/) |
| Sample data and the earlier version | `طلبات_الشراء.xlsx`, `محادثة_القروب.txt`, `جدول_الصلاحيات.pdf`, `النظام_السابق/` |

### How each problem is solved

| Problem | Solution |
|---|---|
| Requests get lost in the group | The request is filed from the phone with a quotation photo and gets a number at once |
| "OK approved" with no request number | Approving is a button on the request page, recorded with the user's name and time |
| Requesters don't know the status | The status is shown, with the name of the person it is waiting for |
| The CFO learns about spending too late | A monthly dashboard of approved and pending amounts, with CSV export |
| Approval matrix FIN-POL-007 (as changed on 16 November) | The server enforces it: order of stages, a PM only for their own project, nobody approves their own request, and nobody approves two stages of one request |
| Splitting a need to stay under a limit | Close requests from the same supplier are added up, and the request is raised to the level the total requires |
| Duplicates | A duplicate warning is shown to the approver |
| Fahd's leave, Saad's delegation | Dated delegation that ends by itself. During it only Saad approves, recorded "on behalf of Fahd" |
| Site staff on mobile | Mobile-first pages. Amounts accepted as `٤٥ ألف`, `45k` or `45,000` |
| Suppliers later | A separate supplier portal: suppliers see only requests they were invited to and reach no internal page |
| Who did what | An audit log that cannot be edited or deleted, including refused attempts |

### Key findings in the data

- 306 requests, about 8.1M SAR.
- **2 requests approved without an approval the matrix requires:** PR-2026-0057 (373,500 SAR) and PR-2026-0090 (129,000 SAR).
- **28 requests look split**, including Nawaf's tiles (3 requests, each under the 10,000 limit of the time) and Hamad's cables.
- **6 duplicate pairs**, each approved twice.
- **Fahd approved a request during his leave**, after Saad had approved it.
- **All 387 approval messages in the chat have no request number.**
- **45 requests never appear in the chat.**

---

## العربية

نظام ويب عربي لطلبات الشراء والاعتماد، مصمم للجوال أولًا. يحل محل قروب واتساب وملف إكسل: كل طلب يُسجَّل في مكان واحد، ويُوجَّه حسب جدول الصلاحيات، ويرتبط كل اعتماد باسم صاحبه. الشركة وبياناتها بيانات تجريبية للعرض.

### التشغيل

تحتاج **Node.js 22.13 أو أحدث** (`node -v`).

```bash
cd procurement-system-v2
npm start
```

هذا الأمر الوحيد المطلوب: يثبّت المكتبات، وينشئ البيانات التجريبية في أول تشغيل. ملف `.env` مرفق جاهزًا، وليس فيه أسرار.

افتح **http://localhost:3000** وادخل:

> **اسم المستخدم:** `test` · **كلمة المرور:** `test`
>
> حساب مسؤول نظام يرى كل الطلبات، ولوحة المتابعة، والتفويض، والموردين، وسجل العمليات.

لتجربة كل دور، كل الحسابات التجريبية كلمة مرورها أيضًا **`test`**:

| الحساب | الدور |
|---|---|
| `nawaf` | مهندس موقع |
| `bandar` | مدير مشروع |
| `fahd` | المدير المالي |
| `saad` | المالية (المفوَّض عن المدير المالي) |
| `ceo` | الرئيس التنفيذي |
| `deputy` | نائب الرئيس التنفيذي (من 300,000 مع الرئيس التنفيذي) |
| `reem` | المشتريات |
| `sara` | العمليات |
| `supplier1` | مورد خارجي |

قائمة الحسابات كاملة، وسيناريوهات التجربة خطوة بخطوة لكل دور، في [`طريقة_التشغيل.md`](procurement-system-v2/طريقة_التشغيل.md). جرّب بعرض الجوال (F12 ثم أيقونة الجوال)، فالنظام مصمم لموظفي المواقع على الجوال.

| الأمر (داخل `procurement-system-v2`) | ماذا يفعل |
|---|---|
| `npm test` | 91 اختبارًا آليًا: جدول الصلاحيات (القديم والجديد)، والتفويض، والتجزئة والتكرار، وكل حساب وكل صفحة، والمشاريع والمستخدمون، وترقية قاعدة البيانات، والملفات، والجلسات، والمدخلات الخاطئة |
| `npm run analyze` | يعيد تحليل ملف الإكسل والمحادثة |
| `npm run reset` | أوقف الخادم أولًا. يمسح البيانات التجريبية ويبدأ من جديد |

### تعديل 16 نوفمبر 2026

تغيّرت سياسة الاعتماد: الحد الأول صار **7,500** بدل 10,000، ومن **300,000** فأكثر يلزم اعتماد **الرئيس التنفيذي ونائبه معًا**، وأُضيف **مشروع رابع**.

- الجدول الجديد: أقل من 7,500 مدير المشروع. من 7,500 يُضاف المدير المالي. من 50,000 يُضاف الرئيس التنفيذي. من 300,000 الرئيس التنفيذي **ونائبه**، الاثنان لازمان وبأي ترتيب.
- الطلبات المرفوعة قبل التعديل تبقى على مسارها المحفوظ. وتحليل الإكسل يبقى بالجدول الساري في تاريخ كل طلب، فنتائجه لم تتغير.
- حساب جديد `deputy` (نائب الرئيس التنفيذي). وصفحتا **المشاريع** و**المستخدمون** ليضيف المسؤول المشروع الرابع ومديره ومهندسيه دون تعديل الشيفرة (لم يصلني اسمه ولا اسم مديره).
- قاعدة البيانات الموجودة تُرقّى تلقائيًا عند التشغيل دون فقد أي صف. 10 اختبارات جديدة، والمجموع 91.

القرارات والأسئلة المفتوحة: [`docs/change-2026-11-16.md`](docs/change-2026-11-16.md).

### لماذا هذا المشروع

الهدف إصلاح دورة طلبات الشراء انطلاقًا من بياناتها: تحليل ملف الإكسل والمحادثة، ثم بناء نظام يسد الثغرات التي ظهرت، مع شرح كل قرار في التصميم.

ما بُني النظام على أساسه:
- موظفو المواقع يستخدمون الجوال فقط.
- المدير المالي يأخذ إجازة كل بضعة أشهر ويفوّض زميلًا (في البيانات التجريبية: فهد يفوّض سعد من 20 إلى 31 أكتوبر).
- بعض الطلبات تُجزّأ لتبقى تحت حدود الاعتماد.
- الموردون سيدخلون النظام لاحقًا.

### محتويات المشروع

| الجزء | أين تجده |
|---|---|
| نظام يعمل | [`procurement-system-v2/`](procurement-system-v2/) |
| دليل التشغيل والتجربة | [`procurement-system-v2/طريقة_التشغيل.md`](procurement-system-v2/طريقة_التشغيل.md) |
| تحليل الإكسل والمحادثة، مع سكربت يعيد إنتاجه | [`procurement-system-v2/docs/DATA_ANALYSIS.md`](procurement-system-v2/docs/DATA_ANALYSIS.md) |
| مراجعة نسخة سابقة كتبها مطوّر آخر، وسبب إعادة البناء | [`docs/old-system-review.md`](docs/old-system-review.md) |
| قرارات التصميم | [`procurement-system-v2/README.md`](procurement-system-v2/README.md) |
| تعديل 16 نوفمبر: ما تغيّر ولماذا | [`docs/change-2026-11-16.md`](docs/change-2026-11-16.md) |
| وثيقة التصميم النهائية | [`docs/designs/procurement-system.md`](docs/designs/procurement-system.md) |
| مسودة التصميم وتقارير مراجعته | [`docs/review/`](docs/review/) |
| البيانات التجريبية والنسخة السابقة | `طلبات_الشراء.xlsx`، `محادثة_القروب.txt`، `جدول_الصلاحيات.pdf`، `النظام_السابق/` |

### كيف يحل النظام كل نقطة

| النقطة | الحل |
|---|---|
| الطلبات تضيع في القروب | الطلب يُرفع من الجوال مع صورة عرض السعر، ويأخذ رقمًا فورًا |
| «تمام اعتمد» دون رقم طلب | الاعتماد زر داخل صفحة الطلب، باسم المستخدم ووقته |
| صاحب الطلب لا يعرف مصيره | حالة الطلب ظاهرة، ومعها اسم من ينتظر قراره |
| المدير المالي يعرف متأخرًا | لوحة متابعة شهرية لما اعتُمد وما ينتظر، مع تصدير CSV |
| جدول الصلاحيات FIN-POL-007 (بتعديل 16 نوفمبر) | يطبّقه الخادم: ترتيب المراحل، ومدير المشروع لمشروعه فقط، ولا أحد يعتمد طلبه، ولا يعتمد شخص مرحلتين من الطلب نفسه |
| تقسيم الطلب للتحايل على الحد | الطلبات المتقاربة من المورد نفسه تُجمع، ويُرفع مستوى اعتماد الطلب حسب المجموع |
| الطلبات المكررة | تنبيه تكرار يظهر للمعتمِد |
| إجازة فهد وتفويض سعد | تفويض له بداية ونهاية، وينتهي تلقائيًا. خلاله يعتمد سعد وحده، ويُسجَّل «بالنيابة عن فهد» |
| موظفو الموقع على الجوال | صفحات مصممة للجوال أولًا، والمبالغ تُقبل بأي صيغة: `٤٥ ألف` أو `45k` أو `45,000` |
| الموردون لاحقًا | بوابة مورد منفصلة: يرى المورد الطلبات التي دُعي إليها فقط، ولا يصل لأي صفحة داخلية |
| من فعل ماذا؟ | سجل عمليات لا يُعدَّل ولا يُحذف، ومعه المحاولات المرفوضة |

### أهم ما في البيانات

- 306 طلبات بقيمة 8.1 مليون ريال تقريبًا.
- **طلبان معتمدان ينقصهما اعتماد يشترطه الجدول:** PR-2026-0057 بـ 373,500 ريال، وPR-2026-0090 بـ 129,000 ريال.
- **28 طلبًا تبدو مجزّأة**، منها بلاط نواف (3 طلبات، كل منها تحت حد 10,000 الساري وقتها) وكيابل حمد.
- **6 أزواج مكررة**، اعتُمد كل منها مرتين.
- **فهد اعتمد طلبًا خلال إجازته**، بعد أن اعتمده سعد.
- **كل رسائل الاعتماد في المحادثة (387 رسالة) بلا رقم طلب.**
- **45 طلبًا لا يظهر رقمها في المحادثة أصلًا.**

---

## Folder layout / هيكل المجلد

```text
README.md                    this file / هذا الملف
procurement-system-v2/       the new system: code, tests, run guide, data analysis
docs/old-system-review.md    review of the earlier version / مراجعة النسخة السابقة
docs/designs/                final design / التصميم النهائي
docs/review/                 design draft and reviews / المسودة والمراجعات
النظام_السابق/                earlier version by another developer / نسخة سابقة كتبها مطوّر آخر
طلبات_الشراء.xlsx             sample data / بيانات تجريبية
محادثة_القروب.txt
جدول_الصلاحيات.pdf
```
