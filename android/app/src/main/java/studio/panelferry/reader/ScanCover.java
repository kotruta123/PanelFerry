package studio.panelferry.reader;

import android.animation.ValueAnimator;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.webkit.WebView;
import android.widget.*;

/** Leave the WebView attached for lazy images, but never expose its scroll pass. */
@android.annotation.SuppressLint("ViewConstructor") // Bound to a live WebView; never inflated from XML.
final class ScanCover extends FrameLayout {
    private final ReaderActivity activity;
    private final WebView page;
    private final TextView title;
    private final Button manual;
    private final int accessibility, focusable;
    private final boolean touchFocus;

    ScanCover(ReaderActivity activity, WebView page, Runnable showWebsite) {
        super(activity);
        this.activity = activity;
        this.page = page;
        accessibility = page.getImportantForAccessibility();
        focusable = page.getFocusable();
        touchFocus = page.isFocusableInTouchMode();
        boolean dark = activity.toolbarColor() != 0xffffffff;
        setBackgroundColor(dark ? 0xff10151e : 0xfff6f4ef);
        setClickable(true);
        setPadding(dp(16), dp(12), dp(16), dp(12));
        ScrollView scroll = new ScrollView(activity) {
            @Override protected void onMeasure(int width, int height) {
                super.onMeasure(MeasureSpec.makeMeasureSpec(Math.min(dp(344), MeasureSpec.getSize(width)), MeasureSpec.EXACTLY), height);
            }
        };
        scroll.setOverScrollMode(OVER_SCROLL_NEVER);
        LinearLayout card = new LinearLayout(activity);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(dp(24), dp(24), dp(24), dp(20));
        GradientDrawable paper = new GradientDrawable();
        paper.setColor(activity.toolbarColor());
        paper.setCornerRadius(dp(22));
        paper.setStroke(dp(1), dark ? 0xff39404b : 0xffe6e2d9);
        card.setBackground(paper);
        ImageView mark = new ImageView(activity);
        mark.setImageResource(R.drawable.ferry);
        card.addView(mark, dp(46), dp(46));
        title = new TextView(activity.toolbarContext());
        title.setGravity(Gravity.CENTER);
        title.setTextSize(20);
        title.setTextColor(dark ? 0xfff3f5f9 : 0xff17263d);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setPadding(0, dp(12), 0, dp(6));
        title.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        card.addView(title);
        TextView detail = new TextView(activity.toolbarContext());
        detail.setText(activity.ui("Pages stay hidden during the scan.", "Во время сканирования страницы скрыты."));
        detail.setGravity(Gravity.CENTER);
        detail.setTextSize(15);
        detail.setTextColor(dark ? 0xffafb6c4 : 0xff5e6573);
        detail.setPadding(0, 0, 0, dp(16));
        card.addView(detail);
        ProgressBar progress = new ProgressBar(activity.toolbarContext(), null, android.R.attr.progressBarStyleHorizontal);
        progress.setIndeterminate(ValueAnimator.areAnimatorsEnabled());
        progress.setIndeterminateTintList(ColorStateList.valueOf(dark ? 0xffff9479 : 0xffd95439));
        card.addView(progress, -1, dp(8));
        manual = new Button(activity.toolbarContext(), null, android.R.attr.borderlessButtonStyle);
        manual.setText(activity.ui("View website", "Открыть сайт"));
        manual.setAllCaps(false);
        manual.setOnClickListener(v -> { if (showWebsite != null) showWebsite.run(); });
        if (showWebsite != null) {
            LinearLayout.LayoutParams button = new LinearLayout.LayoutParams(-2, -2);
            button.topMargin = dp(12);
            card.addView(manual, button);
        }
        scroll.addView(card, -1, -2);
        addView(scroll, new LayoutParams(-2, -2, Gravity.CENTER));
        protect(false);
        // Animate only the card. The opaque layer must be in place on frame one.
        if (ValueAnimator.areAnimatorsEnabled()) {
            card.setTranslationY(dp(8));
            card.setAlpha(.65f);
            card.animate().translationY(0).alpha(1).setDuration(180).start();
        }
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    void protect(boolean scanning) {
        setVisibility(VISIBLE);
        page.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        page.clearFocus();
        page.setFocusable(false);
        title.setText(scanning ? activity.ui("Scanning chapter…", "Сканируем главу…")
            : activity.ui("Opening page…", "Открываем страницу…"));
        manual.setVisibility(scanning ? GONE : VISIBLE);
    }

    void reveal() {
        page.setImportantForAccessibility(accessibility);
        page.setFocusable(focusable);
        page.setFocusableInTouchMode(touchFocus);
        setVisibility(GONE);
    }
}
