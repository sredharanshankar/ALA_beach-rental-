import {
    Store, beaches, items, findItem, money, bookingStatus, rentalTotal,
    returnCode, normalizeCode, isOpen, paymentMethods,
} from "./store.mjs?v=3";

const store = new Store();
const $ = selector => document.querySelector(selector);
const main = $("#main");
const modal = $("#modal");
const state = {
    beach: beaches[0], quantity: 1, hours: 2, method: "UPI",
    verified: "", operatorInput: "", pendingAccount: null, messages: [],
};
const screens = {
    rentals:"My rentals", help:"Help desk", payments:"Payments", operator:"Operator desk",
    login:"Log in", signup:"Sign up", "mobile-login":"Mobile login", profile:"Your profile", chat:"Beach guide",
};
const accountScreens = new Set(["login", "signup", "mobile-login"]);
const icons = {
    pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
    house:'<path d="m3 10 9-7 9 7v10H3V10Z"/><path d="M9 20v-6h6v6"/>',
    bag:'<path d="M4 8h16l1 13H3L4 8Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
    return:'<path d="M9 5 3 11l6 6"/><path d="M3 11h12a5 5 0 0 1 0 10h-2"/>',
    help:'<path d="M20 15a4 4 0 0 1-4 4H9l-5 3v-5a4 4 0 0 1-1-3V7a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4Z"/><path d="M8 9h7m-7 4h5"/>',
    account:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    shop:'<path d="M4 11v9h16v-9M3 11h18l-2-7H5l-2 7Zm6 9v-5h6v5"/>',
    card:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/>',
    check:'<path d="m5 12 4 4L19 6"/>',
    chevron:'<path d="m9 6 6 6-6 6"/>',
};
const ico = (name, size = 20) => '<svg aria-hidden="true" viewBox="0 0 24 24" width="' + size + '" height="' + size +
    '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' + icons[name] + '</svg>';
const text = value => String(value ?? "").replace(/[&<>"']/g, character =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[character]);
const e = text;
const date = value => new Intl.DateTimeFormat("en-IN", {dateStyle:"medium", timeStyle:"short"}).format(value);
const duration = hours => hours + (hours === 1 ? " hour" : " hours");
const route = () => location.hash.slice(1) || "home";
const navigate = next => {
    if (route() === next) render();
    else location.hash = next === "home" ? "" : next;
};
const path = name => name === "home" ? "#" : "#" + name;
const asset = file => "./assets/" + file;
const image = (file, css="", alt="") => '<img class="' + css + '" src="' + asset(file) + '" alt="' + e(alt) + '">';
const link = (label, destination, css="primary", icon="") =>
    '<a class="button ' + css + '" href="' + path(destination) + '">' + (icon ? ico(icon) : "") + e(label) + '</a>';
const action = (label, operation, css="primary", value="", icon="") =>
    '<button type="button" class="button ' + css + '" data-action="' + operation + '" data-value="' +
    e(value) + '">' + (icon ? ico(icon) : "") + e(label) + '</button>';
const tag = value => '<span class="tag">' + e(value) + '</span>';
const row = (name, value, css="") =>
    '<div class="line-item ' + css + '"><span>' + e(name) + '</span><strong>' + e(value) + '</strong></div>';
const sectionTitle = (title, subtitle="") =>
    '<div class="section-heading"><h1>' + e(title) + '</h1>' +
    (subtitle ? '<p>' + e(subtitle) + '</p>' : "") + '</div>';
const panel = (content, css="") => '<section class="panel ' + css + '">' + content + '</section>';
const back = (label, destination) => '<a class="breadcrumb" href="' + path(destination) + '">' + e(label) + '</a>';
const select = (label, name, choices, current) => '<label class="field"><span>' + e(label) +
    '</span><span class="select-wrap"><select name="' + name + '">' +
    choices.map(value => '<option' + (value === current ? ' selected' : '') + '>' + e(value) + '</option>').join("") +
    '</select></span></label>';
const field = (label, name, type="text", placeholder="", attrs="") =>
    '<label class="field"><span>' + e(label) + '</span><input name="' + name + '" type="' + type +
    '" placeholder="' + e(placeholder) + '" ' + attrs + ' required></label>';
const submit = label => '<button type="submit" class="button primary">' + e(label) + '</button>';

function header(current) {
    const profile = store.profile;
    const brand = '<a class="brand" href="' + path(profile ? "home" : "login") + '" aria-label="ALA home">' +
        image("logo.png", "brand-icon") + '<span class="brand-word">ALA</span><span class="brand-sub">Beach Rentals</span></a>';
    $("#mobile-nav").hidden = !profile;
    document.body.classList.toggle("signed-out", !profile);
    if (!profile) {
        const signup = current === "signup";
        $("#topbar").innerHTML = '<div class="shell topbar-inner">' + brand +
            link(signup ? "Log in" : "Sign up", signup ? "login" : "signup", "outline account-link", "account") + '</div>';
        $("#mobile-nav").innerHTML = "";
        $("#footer").innerHTML = "";
        $("#assistant").innerHTML = "";
        return;
    }
    const rent = current === "home" || current === "gear" || current.startsWith("gear/") || current.startsWith("checkout/");
    const section = rent ? "gear" : (current.startsWith("booking/") ? "rentals" : current);
    const entries = [["gear","Rent gear","bag"], ["rentals","My rentals","return"], ["help","Help desk","help"]];
    $("#topbar").innerHTML = '<div class="shell topbar-inner">' + brand +
        '<nav class="desktop-nav" aria-label="Main navigation">' +
        entries.map(([href,label]) => '<a href="#' + href + '"' + (section === href ? ' aria-current="page"' : "") + '>' + label + '</a>').join("") +
        '</nav>' + link("My profile", "profile", "outline account-link", "account") + '</div>';
    $("#mobile-nav").innerHTML = [["home","Home","house"], ...entries].map(([href,label,icon]) =>
        '<a href="' + path(href) + '"' + ((current === "home" ? href === "home" : section === href) ? ' aria-current="page"' : "") + '>' +
        ico(icon, 19) + '<span>' + label + '</span></a>').join("");
    $("#footer").innerHTML = '<div class="shell footer-inner"><a class="brand footer-brand" href="#" aria-label="ALA home">' +
        image("logo.png", "brand-icon") + '<span class="brand-word">ALA</span></a>' +
        '<nav aria-label="Rental services"><a href="#operator">Operator desk</a><a href="#payments">Payments</a>' +
        '<a href="#help">Help desk</a></nav><span class="quiet-text">Chennai, India</span></div>';
    $("#assistant").innerHTML = current === "chat" ? "" :
        '<a class="assistant-pill" href="#chat">' + image("mascot_wave.png") + '<span>Chat with me</span></a>';
}

function catalog() {
    const tiles = [
        ["chair","Chairs","A seat with back support.","mint"],
        ["umbrella","Umbrellas","Your own spot in the shade.","sand"],
        ["mat","Mats","A clean spot on the sand.","blue"],
        ["regular","Packages","Gear for beach days together.","coral"],
    ];
    const current = store.current;
    return '<div class="shell homepage"><section class="hero" aria-labelledby="hero-title"><div class="hero-copy">' +
        '<p class="hero-label">' + ico("pin", 17) + ' Chennai’s beach rental service</p>' +
        '<h1 id="hero-title">Beach days<br><em>made easy.</em></h1>' +
        '<p class="hero-intro">Rent a chair, find some shade, and settle in. Pick up your beach gear right by the shore.</p>' +
        '<div class="hero-actions">' + link("Browse gear", "gear") +
        link("My rentals", "rentals", "quiet") + '</div></div>' +
        '<div class="hero-image">' + image("hero.webp", "coast-photo", "Beach chairs and a striped umbrella near the shore") +
        '<span class="hero-mascot">' + image("mascot_wave.png") + '</span></div></section>' +
        (current ? '<aside class="booking-bar">' + ico("bag") + '<div><strong>Current booking</strong><span>' +
        e(findItem(current.itemId).name) + ' · ' + e(current.beach) + '</span></div>' + link("View rental", "rentals", "outline") + '</aside>' : '') +
        '<section class="catalog" id="gear" aria-labelledby="gear-title"><div class="catalog-head"><div><h2 id="gear-title">Find your beach gear</h2>' +
        '<p>Pick a beach, then choose what you’ll need.</p></div><div class="location-picker">' + ico("pin") +
        select("Pickup location", "beach", beaches, state.beach) + '</div></div><div class="gear-grid">' +
        tiles.map(([id,label,description,color]) => {
            const item = findItem(id);
            return '<a class="gear-card ' + color + '" href="#gear/' + id + '"><div class="gear-illustration">' +
                image(item.asset + ".png") + '</div><div class="gear-caption"><h3>' + label + '</h3><p>' + e(description) +
                '</p><span class="gear-price">' + (id === "regular" ? "From " : "") + money(item.rate) + ' <small>/ hr</small></span>' +
                '<span class="gear-more">' + ico("chevron", 17) + '</span></div></a>';
        }).join("") + '</div></section><section class="visit"><div class="visit-image">' +
        image("beach.jpg", "", "Visitors along the Besant Nagar shoreline") + '</div><div class="visit-copy">' +
        '<h2>Pick up at the shore.</h2><p>Choose an ALA station, show your booking code to the operator, and collect your gear. Return it to the same station when you’re done.</p>' +
        link("Get help", "help", "outline", "help") + '</div></section></div>';
}

function detail(item) {
    const availability = store.available(state.beach, item.id);
    state.quantity = Math.min(Math.max(1, state.quantity), Math.max(1, availability));
    const options = item.package ? '<div class="choices" aria-label="Package size">' +
        items.filter(variant => variant.package).map(variant => '<a href="#gear/' + variant.id + '"' +
        (item.id === variant.id ? ' aria-current="page"' : '') + '>' + e(variant.name.replace(" package", "")) + '</a>').join("") + '</div>' : '';
    const color = ({chair:"mint",umbrella:"sand",mat:"blue"})[item.id] || "coral";
    return '<div class="shell page">' + back("All beach gear", "gear") +
        '<div class="detail-grid"><div class="detail-image ' + color + '">' + image(item.asset + ".png", "", item.name) + '</div>' +
        '<div class="detail-copy">' + sectionTitle(item.name, item.description) + options +
        '<p class="includes"><strong>Includes</strong> ' + e(item.contents) + '</p>' + tag(money(item.rate) + " per hour") +
        '<div class="detail-forms">' + select("Pickup location", "beach", beaches, state.beach) +
        '<div class="step-grid">' + stepper("Quantity", "quantity", state.quantity, Math.max(1, availability)) +
        stepper("Duration", "hours", state.hours, 8, " hr") + '</div></div>' +
        row("Rental total", money(item.rate * state.quantity * state.hours), "total") +
        (availability ? link("Continue to booking", "checkout/" + item.id) :
            '<p class="error">This gear is currently unavailable at this station.</p>') + '</div></div></div>';
}

function stepper(label, property, value, cap, suffix="") {
    return '<div class="field"><span>' + label + '</span><div class="stepper"><button type="button" data-action="step" data-value="' +
        property + ':-1" aria-label="Decrease ' + label.toLowerCase() + '"' + (value <= 1 ? " disabled" : "") + '>−</button><output>' +
        value + suffix + '</output><button type="button" data-action="step" data-value="' + property +
        ':1" aria-label="Increase ' + label.toLowerCase() + '"' + (value >= cap ? " disabled" : "") + '>+</button></div></div>';
}

function checkout(item) {
    const total = item.rate * state.quantity * state.hours;
    return '<div class="shell page narrow">' + back("Back to " + item.name, "gear/" + item.id) + sectionTitle("Booking summary") +
        panel('<div class="product-line">' + image(item.asset + ".png") + '<div><h2>' + e(item.name) + '</h2><p>' + e(state.beach) +
        '</p></div></div>' + row("Quantity", state.quantity) + row("Duration", duration(state.hours)) +
        row("Hourly rate", money(item.rate)) + row("Total", money(total), "total"), "mint-panel") +
        (store.current ? panel('<p>You already have a current booking.</p>' + link("View my rental", "rentals")) :
        '<div class="flow">' + select("Payment method", "method", paymentMethods, state.method) +
        (state.method === "UPI" && store.upis.length ? '<p class="quiet-text">Saved UPI ID · ' + e(store.upis[0]) + '</p>' : '') +
        action(state.method === "Cash at station" ? "Reserve gear" : "Proceed to pay", "reserve-prompt", "primary", item.id) +
        '<p class="quiet-text">Demo checkout. Payments and bookings are saved to your account.</p></div>') + '</div>';
}

function qr(code) {
    if (typeof globalThis.qrcode !== "function") return "";
    const generator = globalThis.qrcode(0, "M");
    generator.addData(code);
    generator.make();
    const qrData = generator.createDataURL(4, 16);
    return '<img class="qr" src="' + qrData + '" alt="' + e("QR code for " + code) + '">';
}

function codeCard(code, label) {
    return '<div class="code-card">' + qr(code) + '<div><span>' + label + '</span><strong>#' + e(code) + '</strong></div></div>';
}

function confirmation(booking) {
    if (!booking) return emptyPage("Booking unavailable", "Try reopening the booking from your rental history.", "rentals", "My rentals");
    if (booking.status !== "reserved") return rentals();
    const item = findItem(booking.itemId);
    return '<div class="shell page narrow">' + sectionTitle("You’re booked!", "Show your booking code at the ALA station.") +
        panel('<div class="success-icon">' + ico("check", 30) + '</div><h2>' + e(booking.beach) + '</h2><p>' +
            e(item.name) + ' · ' + duration(booking.hours) + '</p>' + tag(bookingStatus(booking)) +
            codeCard(booking.id, "Pickup code"), "mint-panel") +
        '<div class="button-row">' + link("View my rental", "rentals", "primary") + link("Open operator desk", "operator", "outline") + '</div></div>';
}

function countdown(booking) {
    if (!booking.end) return "";
    const minutes = Math.ceil((booking.end - Date.now()) / 60000);
    if (minutes <= 0) return "Rental time ended";
    if (minutes < 60) return minutes + " min left";
    const rest = minutes % 60;
    return Math.floor(minutes / 60) + " hr" + (rest ? " " + rest + " min" : "") + " left";
}

function rentalCard(booking) {
    const item = findItem(booking.itemId);
    const status = booking.status;
    let content = '<h2>' + e(booking.beach) + '</h2><p>' + e(item.name) + ' · ' + duration(booking.hours) + '</p>' +
        '<span class="tag" ' + (status === "active" ? 'id="active-countdown"' : '') + '>' +
        e(bookingStatus(booking) + (status === "active" ? " · " + countdown(booking) : "")) + '</span>';
    if (status === "reserved") {
        content += codeCard(booking.id, "Pickup code") + '<p>Show this code to collect your gear.</p>' +
            link("Open operator desk", "operator", "primary") + link("Manage payment", "payments", "outline");
    } else {
        content += codeCard(returnCode(booking), "Return code");
        if (status === "returnRequested") {
            content += '<p>Show this code when you hand over your gear. The station operator will confirm the return.</p>' +
                link("Open operator desk", "operator");
        } else {
            content += '<p>Return your equipment to the same ALA station.</p>' + action("Confirm return", "return-prompt", "primary", booking.id);
            if (booking.end > Date.now() && booking.hours < 8) content += action("Extend rental", "extend-prompt", "outline", booking.id);
        }
    }
    return panel(content, "mint-panel booking-panel");
}

function rentals() {
    const current = store.current;
    const past = store.bookings.filter(booking => !isOpen(booking));
    return '<div class="shell page narrow">' + sectionTitle("My rentals", "Pickup codes, extensions, and returns.") +
        (current ? rentalCard(current) : panel('<h2>No current rental</h2><p>Choose beach gear to start a booking.</p>' +
            link("Browse gear", "gear"), "empty-panel")) +
        (past.length ? '<h2 class="subheading">Past rentals</h2>' + past.map(booking =>
            panel('<div class="line-item"><div><h3>' + e(findItem(booking.itemId).name) + '</h3><p>' + e(booking.beach) +
                ' · #' + e(booking.id) + '</p></div>' + tag(bookingStatus(booking)) + '</div>')).join("") : "") + '</div>';
}

function operatorDesk() {
    const verified = state.verified ? store.lookup(state.verified) : null;
    let details = "";
    if (verified && validOperatorCode(verified, state.verified)) {
        const item = findItem(verified.itemId);
        details = panel('<h2>Verified booking</h2><p><strong>' + e(item.name) + ' × ' + verified.quantity + '</strong></p><p>' +
            e(verified.beach) + ' · #' + e(verified.id) + '</p>' + tag(bookingStatus(verified)) +
            (verified.status === "reserved" ? action("Confirm gear handover", "handover", "primary", verified.id) : "") +
            (verified.status === "returnRequested" ? action("Confirm gear return", "handover", "primary", returnCode(verified)) : ""), "mint-panel");
    }
    const history = store.bookings.length ? store.bookings.map(booking => row("#" + booking.id + " · " +
        findItem(booking.itemId).name, bookingStatus(booking))).join("") : '<p>No bookings in this profile.</p>';
    return '<div class="shell page narrow">' + sectionTitle("Operator desk", "Verify codes to hand over equipment and receive returns.") +
        panel('<form class="flow" data-form="operator">' + field("Booking or return code", "code", "text", "ALA-408", 'autocapitalize="characters"') +
        '<p class="form-error" role="alert" hidden></p>' + submit("Verify code") +
        (store.current ? action("Use current booking code", "fill-code", "quiet") : "") + '</form>') +
        details + panel('<h2>Order history</h2>' + history) +
        (store.issues.length ? panel('<h2>Gear reports</h2>' + store.issues.map(issue =>
            '<div class="history-row"><strong>' + e(issue.kind) + '</strong><p>' + e(issue.message) + '</p></div>').join("")) : "") + '</div>';
}

function validOperatorCode(booking, code) {
    return booking.status === "returnRequested" ? code === returnCode(booking) : code === booking.id;
}

function payments() {
    const methods = store.upis.map(upi => '<div class="line-item"><span>UPI · ' + e(upi) + '</span>' +
        action("Edit", "upi-prompt", "quiet compact", upi) + '</div>').join("");
    const transactions = store.transactions.map(transaction => '<div class="line-item transaction"><div><strong>' +
        e(transaction.title) + '</strong><p>' + e(transaction.beach) + ' · ' + date(transaction.date) + '</p><span class="status-text">' +
        e(transaction.status) + '</span></div><strong>' + money(transaction.amount) + '</strong></div>').join("");
    return '<div class="shell page narrow">' + sectionTitle("Payment management", "Saved payment methods, transactions, and refunds.") +
        panel('<h2>Saved methods</h2>' + (methods || '<p>No saved payment method yet.</p>') +
        action("Add payment method", "upi-prompt", "outline"), "mint-panel") +
        panel('<h2>Recent transactions</h2>' + (transactions || '<p>Your rental payments will appear here.</p>')) +
        action("Request a refund", "refund-prompt", "outline") + '</div>';
}

function help() {
    return '<div class="shell page"><div class="narrow-inner">' + sectionTitle("Review & help desk", "Tell us about your visit or get help with your gear.") +
        panel('<form class="flow" data-form="review"><h2>Rate your experience</h2><fieldset class="star-set"><legend class="sr-only">Star rating</legend>' +
        [5,4,3,2,1].map(value => '<input type="radio" name="rating" value="' + value + '" id="rating-' + value +
        '" required><label for="rating-' + value + '" title="' + value + ' stars"><span class="sr-only">' + value + ' stars</span>★</label>').join("") +
        '</fieldset><label class="field"><span>Your review</span><textarea name="message" rows="4" maxlength="800" placeholder="Write a review"></textarea></label>' +
        '<p class="form-error" role="alert" hidden></p>' + submit("Submit review") + '</form>', "mint-panel") +
        panel('<h2>Need help?</h2><div class="button-row">' +
            action("Report gear issue", "issue-prompt", "outline") + action("Contact beach desk", "contact", "outline") + '</div>') +
        link("Chat with the ALA seagull", "chat", "quiet", "help") + '</div></div>';
}

function guideReply(question) {
    const value = question.toLowerCase();
    if (/refund|cancel/.test(value)) return "Open Payments to request a refund or cancel an uncollected booking.";
    if (/price|pay|card|upi|cash/.test(value)) return "Hourly prices start at ₹60 for a mat. Checkout has demo options for UPI, card, and cash at the station.";
    if (/extend|longer/.test(value)) return "Open My rentals, choose Extend rental, and confirm the extra time and price.";
    if (/return/.test(value)) return "Open My rentals to see your return code and request the return. Show that code at the same station.";
    if (/pick|collect|station|code/.test(value)) return "Show the pickup code from My rentals at the ALA station on your booking.";
    if (/broken|report|issue|help/.test(value)) return "Open Help desk and select Report gear issue to save the details for the demo operator.";
    if (/rent|book|gear/.test(value)) return "Open Rent gear, pick your beach, and choose your equipment and duration.";
    return "I can help with rentals, pickup, extensions, returns, and payments. What would you like to know?";
}

function chat() {
    const suggestions = ["How do I rent gear?", "Where do I pick up?", "How do I return my gear?"];
    const messages = [{reply:"Hi! I’m the ALA seagull. Ask me about your beach visit."}, ...state.messages];
    return '<div class="shell page narrow">' + sectionTitle("Ask the ALA seagull") +
        panel('<div class="chat-thread" aria-live="polite">' + messages.map(message => message.reply ?
            '<div class="chat-row">' + image("mascot.png") + '<p>' + e(message.reply) + '</p></div>' :
            '<div class="chat-row visitor"><p>' + e(message.question) + '</p></div>').join("") + '</div>' +
            (state.messages.length ? "" : '<div class="chat-suggestions">' +
                suggestions.map(question => action(question, "ask", "outline compact", question)).join("") + '</div>') +
            '<form class="flow" data-form="chat">' + field("Message", "question", "text", "Ask a question", 'maxlength="300"') +
            submit("Send message") + '</form>', "mint-panel") + '</div>';
}

function auth(current) {
    const signup = current === "signup";
    const mobile = current === "mobile-login";
    return '<div class="shell page narrow">' + sectionTitle(screens[current],
        signup ? "Create your ALA account to book beach gear." : mobile ? "Enter the mobile number and password on your ALA account." : "Log in or create an account to book beach gear.") +
        panel('<form class="flow" data-form="' + current + '">' +
            (signup ? field("Full name", "name", "text", "Your name", 'autocomplete="name" maxlength="80"') : "") +
            (!mobile ? field("Email", "email", "email", "you@example.com", 'autocomplete="email"') : "") +
            (mobile || signup ? field("Mobile number", "phone", "tel", "10-digit mobile number", 'autocomplete="tel"') : "") +
            field("Password", "password", "password", signup ? "At least 6 characters" : "Your password",
                signup ? 'minlength="6" autocomplete="new-password"' : 'autocomplete="current-password"') +
            '<p class="form-error" role="alert" hidden></p>' + submit(signup ? "Verify mobile number" : "Log in") + '</form>') +
        '<div class="auth-actions">' + (current === "login" ? link("Log in with mobile", "mobile-login", "outline") +
            link("Create an account", "signup", "outline") : link("Back to log in", "login", "outline")) +
        '</div><p class="quiet-text">Your ALA account is saved in the database so you can log back in anytime.</p></div>';
}

function profile() {
    const person = store.profile;
    if (!person) return auth("login");
    return '<div class="shell page narrow">' + sectionTitle("Your profile") +
        panel('<h2>' + e(person.name) + '</h2>' + (person.email ? '<p>' + e(person.email) + '</p>' : '') +
            (person.phone ? '<p>' + e(person.phone) + '</p>' : ''), "mint-panel") + panel('<nav class="flow" aria-label="Profile services">' +
        link("My rentals", "rentals", "outline", "return") + link("Payments", "payments", "outline", "card") +
        link("Operator desk", "operator", "outline", "shop") + action("Sign out", "sign-out", "quiet") + '</nav>') + '</div>';
}

function emptyPage(title, subtitle, destination, label) {
    return '<div class="shell page narrow">' + sectionTitle(title, subtitle) + link(label, destination) + '</div>';
}

function render({changed=false} = {}) {
    let current = route();
    const signedIn = !!store.profile;
    const accountScreen = accountScreens.has(current);
    if (accountScreen ? signedIn : !signedIn) {
        current = signedIn ? "home" : "login";
        history.replaceState(null, "", path(current));
        changed = true;
    }
    const [kind, slug] = current.split("/");
    const item = findItem(slug);
    const booking = kind === "booking" ? store.lookup(slug || "") : null;
    let view;
    document.title = (screens[current] || (item && (kind === "gear" || kind === "checkout") ? item.name : "")) ?
        (screens[current] || item.name) + " | ALA Beach Rentals" : "ALA Beach Rentals";
    if (current === "home" || current === "gear") view = catalog();
    else if (kind === "gear" && item) view = detail(item);
    else if (kind === "checkout" && item) view = checkout(item);
    else if (kind === "booking") view = confirmation(booking);
    else {
        const pages = {rentals, operator:operatorDesk, payments, help, chat, profile,
            login:() => auth(current), signup:() => auth(current), "mobile-login":() => auth(current)};
        view = Object.hasOwn(pages, current) ? pages[current]() : emptyPage("Page unavailable", "", "home", "Go home");
    }
    header(current);
    main.innerHTML = view;
    if (kind === "operator" && state.operatorInput) {
        const input = main.querySelector('input[name="code"]');
        if (input) input.value = state.operatorInput;
    }
    if (changed) {
        if (modal.open) modal.close();
        if (current === "gear") requestAnimationFrame(() => $("#gear")?.scrollIntoView({block:"start"}));
        else window.scrollTo({top:0});
        main.focus({preventScroll:true});
    }
}

function notify(message) {
    const notice = $("#notice");
    notice.textContent = message;
    notice.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => { notice.hidden = true; }, 4400);
}

function dialog(title, content) {
    modal.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + e(title) + '</h2>' +
        '<button type="button" class="close" data-action="close" aria-label="Close dialog">×</button></div>' + content;
    if (!modal.open) modal.showModal();
    else modal.querySelector("button")?.focus();
}

function confirmAction(title, message, buttonLabel, operation, value) {
    dialog(title, '<div class="flow"><p>' + e(message) + '</p>' + action(buttonLabel, operation, "primary", value) +
        action("Go back", "close", "quiet") + '</div>');
}

function issueDialog() {
    dialog("Report gear issue", '<form class="flow" data-form="issue">' +
        select("Issue", "kind", ["Damaged gear","Missing equipment","Pickup or return problem","Other"], "Damaged gear") +
        '<label class="field"><span>Describe the issue</span><textarea name="message" rows="4" maxlength="800" required></textarea></label>' +
        '<p class="form-error" role="alert" hidden></p>' + submit("Save issue report") + '</form>');
}

function ask(question) {
    const clean = question.trim();
    if (!clean) return;
    state.messages.push({question:clean}, {reply:guideReply(clean)});
    render();
    const input = main.querySelector('[name="question"]');
    if (input) input.focus({preventScroll:true});
    main.querySelector(".chat-thread")?.scrollTo(0, 100000);
}

async function processAction(operation, value) {
    if (operation === "close") {
        modal.close();
        return;
    }
    if (!store.profile) {
        render({changed:true});
        return;
    }
    const [, id] = route().split("/");
    switch (operation) {
        case "sign-out":
            await store.signOut();
            state.verified = "";
            state.operatorInput = "";
            state.messages = [];
            navigate("login");
            notify("Signed out.");
            break;
        case "step": {
            const [property, direction] = value.split(":");
            const cap = property === "hours" ? 8 : Math.max(1, store.available(state.beach, id));
            if (property === "quantity" || property === "hours") {
                state[property] = Math.max(1, Math.min(state[property] + Number(direction), cap));
                render();
                document.querySelector('[data-action="step"][data-value="' + value + '"]:not(:disabled)')?.focus({preventScroll:true});
            }
            break;
        }
        case "reserve-prompt": {
            const item = findItem(value);
            const total = money(item.rate * state.quantity * state.hours);
            const cash = state.method === "Cash at station";
            confirmAction(cash ? "Reserve your equipment?" : "Confirm demo payment?",
                cash ? total + " will be due at the ALA station." : "Record a simulated payment of " + total + " by " + state.method + "?",
                cash ? "Confirm reservation" : "Pay " + total, "reserve", value);
            break;
        }
        case "reserve": {
            const booking = await store.reserve({beach:state.beach, itemId:value, quantity:state.quantity, hours:state.hours, method:state.method});
            modal.close();
            navigate("booking/" + booking.id);
            break;
        }
        case "return-prompt":
            confirmAction("Request return?", "Present your return code to the operator when you hand over the gear.", "Request return", "request-return", value);
            break;
        case "request-return":
            await store.requestReturn(value);
            modal.close();
            render();
            notify("Return requested.");
            break;
        case "extend-prompt": {
            const booking = store.lookup(value);
            const length = Array.from({length:8 - booking.hours}, (_, index) => String(index + 1));
            dialog("Extend rental", '<form class="flow" data-form="extend" data-id="' + e(value) + '">' +
                select("Additional hours", "extension", length, "1") + select("Payment method", "extensionMethod", paymentMethods, booking.method) +
                '<div id="extension-price">' + row("Additional charge", money(findItem(booking.itemId).rate * booking.quantity), "total") + '</div>' +
                '<p class="form-error" role="alert" hidden></p>' + submit("Confirm extension") + '</form>');
            break;
        }
        case "fill-code": {
            const current = store.current;
            if (current) verify(current.status === "returnRequested" ? returnCode(current) : current.id);
            break;
        }
        case "handover": {
            const booking = store.lookup(value);
            const pickup = booking.status === "reserved";
            const balance = rentalTotal(booking) - booking.paid;
            confirmAction(pickup ? "Confirm gear handover" : "Confirm gear return",
                (pickup ? "Mark this gear as handed over?" : "Mark this gear as received?") +
                (balance > 0 ? " Record " + money(balance) + " collected in cash." : ""),
                "Confirm", pickup ? "pickup" : "return-gear", value);
            break;
        }
        case "pickup":
        case "return-gear":
            if (operation === "pickup") await store.pickup(value);
            else await store.confirmReturn(value);
            modal.close();
            render();
            notify(operation === "pickup" ? "Gear handover recorded." : "Gear return recorded.");
            break;
        case "upi-prompt":
            dialog(value ? "Edit UPI ID" : "Add payment method", '<form class="flow" data-form="upi" data-id="' + e(value) + '">' +
                '<p>Save a UPI ID for demo checkouts.</p>' + field("UPI ID", "upi", "text", "name@bank", 'maxlength="140" value="' + e(value) + '"') +
                '<p class="form-error" role="alert" hidden></p>' + submit("Save") +
                (value ? action("Remove UPI ID", "remove-upi", "quiet", value) : "") + '</form>');
            break;
        case "remove-upi":
            await store.removeUpi(value);
            modal.close();
            render();
            notify("UPI ID removed.");
            break;
        case "refund-prompt": {
            const eligible = store.bookings.filter(booking => booking.status === "reserved" ||
                (booking.status === "returned" && booking.paid > 0 && !booking.refundRequested));
            dialog("Refunds", '<div class="flow">' + (eligible.length ? eligible.map(booking =>
                '<div class="history-row"><strong>' + e(findItem(booking.itemId).name) + '</strong><p>#' + e(booking.id) +
                ' · ' + e(booking.beach) + '</p>' + action(booking.status === "reserved" ? "Cancel booking" : "Request refund",
                    "refund-confirm", "outline", booking.id) + '</div>').join("") : '<p>No bookings are eligible for a refund request.</p>') + '</div>');
            break;
        }
        case "refund-confirm": {
            const booking = store.lookup(value);
            const reserved = booking.status === "reserved";
            confirmAction(reserved ? "Cancel booking?" : "Save refund request?", reserved ?
                "This will cancel your reservation and record a simulated refund for any payment already made." :
                "Your request will appear in Recent transactions.",
                reserved ? "Cancel booking" : "Request refund", "refund", value);
            break;
        }
        case "refund":
            await store.refund(value);
            modal.close();
            render();
            notify("Updated in Recent transactions.");
            break;
        case "issue-prompt": issueDialog(); break;
        case "contact":
            dialog("Contact beach desk", '<div class="flow"><p>Speak to the ALA operator at your pickup station.</p>' +
                tag(store.current?.beach || state.beach) + link("Open operator desk", "operator", "outline") + '</div>');
            break;
        case "ask": ask(value); break;
        default: return;
    }
}

function verify(value) {
    const code = normalizeCode(value);
    const booking = store.lookup(code);
    if (!booking || !validOperatorCode(booking, code)) {
        state.verified = "";
        state.operatorInput = value;
        render();
        throw Error(booking ? "Use the separate return code shown in My rentals." : "Booking code not found in this profile.");
    }
    state.verified = code;
    state.operatorInput = code;
    render();
}

function formError(form, message) {
    const display = form?.querySelector(".form-error");
    if (!display) {
        if (message) notify(message);
        return;
    }
    display.textContent = message;
    display.hidden = !message;
}

function promptCode(details) {
    const digits = details.phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    if (!/^\d{10}$/.test(digits)) throw Error("Enter a valid 10-digit mobile number.");
    state.pendingAccount = details;
    dialog("Verify mobile number", '<form class="flow" data-form="otp"><p>Use the demo verification code <strong>482631</strong>.</p>' +
        field("Verification code", "code", "text", "6-digit code", 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"') +
        '<p class="form-error" role="alert" hidden></p>' + submit("Verify mobile number") + '</form>');
}

async function processForm(form) {
    const formName = form.dataset.form;
    if (!store.profile && !accountScreens.has(formName) && formName !== "otp") {
        render({changed:true});
        return;
    }
    const values = Object.fromEntries(new FormData(form));
    switch (formName) {
        case "login":
            await store.signIn(values.email, values.password);
            state.messages = [];
            navigate("home");
            break;
        case "mobile-login":
            await store.signInByPhone(values.phone, values.password);
            state.messages = [];
            navigate("home");
            break;
        case "signup":
            promptCode(values);
            break;
        case "otp": {
            if (values.code.trim() !== "482631") throw Error("Enter the demo code shown above.");
            const request = state.pendingAccount;
            if (!request) throw Error("Start mobile verification again.");
            await store.signUp(request);
            state.messages = [];
            modal.close();
            navigate("home");
            break;
        }
        case "operator": verify(values.code); break;
        case "extend":
            await store.extend(form.dataset.id, Number(values.extension), values.extensionMethod);
            modal.close();
            render();
            notify("Rental extended.");
            break;
        case "upi":
            await store.changeUpi(values.upi, form.dataset.id);
            modal.close();
            render();
            notify("Payment method saved.");
            break;
        case "review":
            await store.saveReview(Number(values.rating), values.message);
            form.reset();
            header(route());
            notify("Thanks for your review.");
            break;
        case "issue":
            await store.reportIssue(values.kind, values.message);
            modal.close();
            render();
            notify("Issue report saved.");
            break;
        case "chat": ask(values.question); break;
        default: return;
    }
}

document.addEventListener("click", async event => {
    if (event.target.closest(".skip")) {
        event.preventDefault();
        main.focus();
        return;
    }
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    button.disabled = true;
    try {
        await processAction(button.dataset.action, button.dataset.value || "");
    } catch (error) {
        const form = document.querySelector('[data-form="operator"]');
        if (button.dataset.action === "fill-code") formError(form, error.message);
        else notify(error.message);
    } finally {
        if (button.isConnected && button.dataset.action !== "step") button.disabled = false;
    }
});

document.addEventListener("submit", async event => {
    const form = event.target;
    if (!form.matches("[data-form]")) return;
    event.preventDefault();
    formError(form, "");
    const button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    try {
        await processForm(form);
    } catch (error) {
        formError(form.isConnected ? form : document.querySelector('[data-form="' + form.dataset.form + '"]'), error.message);
    } finally {
        if (button) button.disabled = false;
    }
});

document.addEventListener("change", event => {
    const {name, value} = event.target;
    if (name === "beach") {
        state.beach = value;
        render();
        document.querySelector('[name="beach"]')?.focus({preventScroll:true});
    } else if (name === "method") {
        state.method = value;
        render();
        document.querySelector('[name="method"]')?.focus({preventScroll:true});
    } else if (name === "extension") {
        const booking = store.lookup(event.target.form.dataset.id);
        $("#extension-price").innerHTML = row("Additional charge",
            money(Number(value) * findItem(booking.itemId).rate * booking.quantity), "total");
    }
});

let previousRoute = route();
window.addEventListener("hashchange", () => {
    if (route().startsWith("gear/")) {
        if (!previousRoute.startsWith("gear/") && !previousRoute.startsWith("checkout/")) {
            state.quantity = 1;
            state.hours = 2;
        }
    }
    if (route() !== "operator") {
        state.verified = "";
        state.operatorInput = "";
    }
    previousRoute = route();
    render({changed:true});
});
modal.addEventListener("close", () => { state.pendingAccount = null; });

setInterval(() => {
    const current = store.current;
    const label = $("#active-countdown");
    if (current && label) label.textContent = "Active · " + countdown(current);
}, 30000);

try {
    await store.init();
} catch (error) {
    notify(error.message);
}
render({changed:route() === "gear"});
