// Persian / RTL fixture for manual checks (docs/fixtures/persian.cs, also seeded into the demo workspace).
// Check: caret + selection alignment, ZWNJ not flagged, Ctrl+Left/Right word navigation, double-click word selection.
using System;

namespace نمونه‌ها;   // Persian identifiers are legal C#

/// <summary>کلاس نمونه برای آزمایش متن فارسی — مثال: ۱۲۳۴۵۶۷۸۹۰ و 1234567890</summary>
public class حساب‌بانکی
{
    // 1. Pure Persian comment line: این یک خط توضیح کاملاً فارسی است.
    // 2. Mixed: این متن شامل English words و عدد 42 و اعداد فارسی ۴۲ است.
    // 3. Parentheses/quotes mirroring: (سلام) «نقل قول» "نقل" [آرایه] {آکولاد}
    // 4. Trailing punctuation: این جمله با نقطه تمام می‌شود.  آیا این پرسش است؟  نه؛ این یک نقطه‌ویرگول است،
    // 5. Arabic vs Persian letters: ك ک ي ی ى  — digits: ٠١٢٣٤٥٦٧٨٩ ۰۱۲۳۴۵۶۷۸۹
    // 6. ZWNJ (نیم‌فاصله): می‌خواهم  نمی‌دانم  کتاب‌ها  خانه‌ی  — shown only when "Show ZWNJ markers" is on.
    // 7. RLM/LRM marks:  ‏راست‌به‌چپ‏  ‎left-to-right‎

    public string نام { get; set; } = "علی‌رضا";
    public decimal موجودی { get; private set; } = 1_000_000m;

    public string Describe(int شماره) =>
        $"حساب شماره {شماره} متعلق به «{نام}» با موجودی {موجودی:N0} ریال است.";

    public const string Mixed = "Hello سلام World دنیا 123 ۱۲۳";   // string literal with mixed scripts

    [Obsolete("از متد جدید استفاده کنید")]
    public void واریز(decimal مبلغ)
    {
        if (مبلغ <= 0) throw new ArgumentException("مبلغ باید مثبت باشد.", nameof(مبلغ));
        موجودی += مبلغ;   // افزایش موجودی
    }

    // 8. A long Persian line to test horizontal scrolling and selection across wrapped bidi runs: لورم ایپسوم متن ساختگی با تولید سادگی نامفهوم از صنعت چاپ و با استفاده از طراحان گرافیک است چاپگرها و متون بلکه روزنامه و مجله در ستون و سطرآنچنان که لازم است.
}
