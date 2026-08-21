/* Capital Hind Finance — site scripts */

// ---------- Set config here before going live ----------
// Razorpay Key ID/Secret now live server-side only, in api/config.php — never in this file.
const UPI_ID = "EzE0108053@CUB";
const PAYEE_NAME = "CAPITAL HIND FINANCE PRIVATE LIMITED";

// ---------- Helpers ----------
function inr(n){
  return "₹" + Math.round(n).toLocaleString("en-IN");
}

// ---------- Mobile nav ----------
document.addEventListener("DOMContentLoaded", function(){
  const burger = document.querySelector(".hamburger");
  const links = document.querySelector(".nav-links");
  if (burger && links){
    burger.addEventListener("click", function(){
      links.classList.toggle("open");
    });
  }
  initEmiCalculator();
  initPayment();

  // ---------- Customer login buttons (Pay EMI / My Account) ----------
  // TODO: Customer login portal is not built yet. Once live, replace the
  // ".customer-login-pending" hrefs (currently "#") in every HTML page's
  // .nav-cta block with the real customer login URL and remove this handler.
  document.querySelectorAll(".customer-login-pending").forEach(function(el){
    el.addEventListener("click", function(e){
      e.preventDefault();
      alert("Customer login portal is launching soon. Please check back shortly.");
    });
  });
});

// ---------- EMI calculator (works on any page containing the sliders) ----------
function initEmiCalculator(){
  const amountEl = document.getElementById("emiAmount");
  const rateEl = document.getElementById("emiRate");
  const tenureEl = document.getElementById("emiTenure");
  if (!amountEl || !rateEl || !tenureEl) return;

  const amountOut = document.getElementById("emiAmountOut");
  const rateOut = document.getElementById("emiRateOut");
  const tenOut = document.getElementById("emiTenOut");
  const monthlyOut = document.getElementById("emiMonthly");
  const totalOut = document.getElementById("emiTotal");
  const interestOut = document.getElementById("emiInterest");

  function calculate(){
    const P = parseFloat(amountEl.value);
    const annualRate = parseFloat(rateEl.value);
    const years = parseFloat(tenureEl.value);
    const n = years * 12;
    const r = annualRate / 12 / 100;

    let emi;
    if (r === 0){
      emi = P / n;
    } else {
      emi = (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    }
    const total = emi * n;
    const interest = total - P;

    if (amountOut) amountOut.textContent = inr(P);
    if (rateOut) rateOut.textContent = annualRate + "%";
    if (tenOut) tenOut.textContent = years + (years == 1 ? " year" : " years");
    if (monthlyOut) monthlyOut.textContent = inr(emi);
    if (totalOut) totalOut.textContent = inr(total);
    if (interestOut) interestOut.textContent = inr(interest);
  }

  [amountEl, rateEl, tenureEl].forEach(function(el){
    el.addEventListener("input", calculate);
  });
  calculate();
}

// ---------- Payment: tabs, UPI QR, deep link, Razorpay, backend logging ----------
function switchTab(tab){
  document.querySelectorAll(".tab").forEach(function(t){
    t.classList.toggle("active", t.dataset.tab === tab);
  });
  const upiPane = document.getElementById("pane-upi");
  const gwPane = document.getElementById("pane-gateway");
  if (upiPane) upiPane.style.display = tab === "upi" ? "block" : "none";
  if (gwPane) gwPane.style.display = tab === "gateway" ? "block" : "none";
}

function buildUpiUri(amount, note){
  const params = new URLSearchParams({
    pa: UPI_ID,
    pn: PAYEE_NAME,
    cu: "INR"
  });
  if (amount && amount > 0) params.set("am", amount.toFixed(2));
  if (note) params.set("tn", note);
  return "upi://pay?" + params.toString();
}

function initPayment(){
  const loanNoEl = document.getElementById("loanNo");
  const amountEl = document.getElementById("payAmount");
  const qrImg = document.getElementById("qrImg");
  const upiLink = document.getElementById("upiDeepLink");
  const rzpBtn = document.getElementById("rzpBtn");
  const utrForm = document.getElementById("utrConfirmForm");
  const utrInput = document.getElementById("utrInput");
  const utrMsg = document.getElementById("utrMsg");

  function refreshUpi(){
    const amount = amountEl ? parseFloat(amountEl.value) || 0 : 0;
    const loanNo = loanNoEl ? loanNoEl.value.trim() : "";
    const note = loanNo ? ("EMI " + loanNo) : "EMI Payment";
    const uri = buildUpiUri(amount, note);

    if (qrImg){
      qrImg.src = "https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=" + encodeURIComponent(uri);
    }
    if (upiLink) upiLink.href = uri;
  }

  if (loanNoEl) loanNoEl.addEventListener("input", refreshUpi);
  if (amountEl) amountEl.addEventListener("input", refreshUpi);
  if (qrImg || upiLink) refreshUpi();

  // "I've paid — confirm with UTR" -> logs a pending_verification record for staff to check
  if (utrForm){
    utrForm.addEventListener("submit", function(e){
      e.preventDefault();
      const loanNo = loanNoEl ? loanNoEl.value.trim() : "";
      const amount = amountEl ? parseFloat(amountEl.value) || 0 : 0;
      const utr = utrInput ? utrInput.value.trim() : "";

      if (!loanNo || !amount || !utr){
        if (utrMsg){ utrMsg.textContent = "Please fill in loan number, amount, and UTR."; utrMsg.style.color = "#a00"; }
        return;
      }

      fetch("api/save-payment.php", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({ loan_no: loanNo, amount: amount, utr: utr, narration: "EMI " + loanNo })
      })
      .then(r => r.json())
      .then(function(res){
        if (utrMsg){
          if (res.ok){
            utrMsg.textContent = "Thanks — we've logged your payment for verification.";
            utrMsg.style.color = "#1E7A4A";
            if (utrInput) utrInput.value = "";
          } else {
            utrMsg.textContent = res.error || "Could not save. Please try again.";
            utrMsg.style.color = "#a00";
          }
        }
      })
      .catch(function(){
        if (utrMsg){ utrMsg.textContent = "Network error — please try again."; utrMsg.style.color = "#a00"; }
      });
    });
  }

  // Razorpay gateway — creates a server-side order first, then verifies the signature after payment.
  if (rzpBtn){
    rzpBtn.disabled = false;
    rzpBtn.textContent = "Pay with Card / Netbanking";
    rzpBtn.addEventListener("click", function(){
      const amount = amountEl ? parseFloat(amountEl.value) || 0 : 0;
      const loanNo = loanNoEl ? loanNoEl.value.trim() : "";
      if (!loanNo || !amount){
        alert("Please enter the loan account number and amount first.");
        return;
      }
      if (typeof Razorpay === "undefined"){
        alert("Payment gateway failed to load. Please check your connection.");
        return;
      }

      rzpBtn.disabled = true;
      rzpBtn.textContent = "Preparing secure checkout...";

      fetch("api/create-order.php", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({ loan_no: loanNo, amount: amount })
      })
      .then(r => r.json())
      .then(function(order){
        rzpBtn.disabled = false;
        rzpBtn.textContent = "Pay with Card / Netbanking";
        if (!order.ok){
          alert(order.error || "Could not start checkout. Please try again.");
          return;
        }
        const options = {
          key: order.key_id,
          order_id: order.order_id,
          amount: order.amount,
          currency: "INR",
          name: PAYEE_NAME,
          description: "EMI Payment — " + loanNo,
          handler: function(response){
            fetch("api/verify-payment.php", {
              method: "POST",
              headers: {"Content-Type": "application/json"},
              body: JSON.stringify(response)
            })
            .then(r => r.json())
            .then(function(v){
              if (v.ok){
                alert("Payment verified. Reference: " + response.razorpay_payment_id);
              } else {
                alert("Payment received but could not be auto-verified. Our team will confirm it manually. Reference: " + response.razorpay_payment_id);
              }
            })
            .catch(function(){
              alert("Payment completed. Reference: " + response.razorpay_payment_id);
            });
          },
          theme: { color: "#7A1730" }
        };
        const rzp = new Razorpay(options);
        rzp.open();
      })
      .catch(function(){
        rzpBtn.disabled = false;
        rzpBtn.textContent = "Pay with Card / Netbanking";
        alert("Network error — please try again.");
      });
    });
  }
}

// ===== Hero photo slideshow =====
(function(){
  var track = document.getElementById('heroTrack');
  if(!track) return;
  var slides = track.querySelectorAll('.hero-slide');
  var dotsWrap = document.getElementById('heroDots');
  var current = 0, timer;

  slides.forEach(function(_, i){
    var dot = document.createElement('button');
    dot.className = 'hero-dot' + (i === 0 ? ' active' : '');
    dot.setAttribute('aria-label', 'Go to slide ' + (i + 1));
    dot.onclick = function(){ goToSlide(i); };
    dotsWrap.appendChild(dot);
  });

  function goToSlide(i){
    current = (i + slides.length) % slides.length;
    track.style.transform = 'translateX(-' + (current * 100) + '%)';
    dotsWrap.querySelectorAll('.hero-dot').forEach(function(d, idx){
      d.classList.toggle('active', idx === current);
    });
    resetTimer();
  }

  window.chfHeroMove = function(delta){ goToSlide(current + delta); };

  function resetTimer(){
    clearInterval(timer);
    timer = setInterval(function(){ goToSlide(current + 1); }, 5500);
  }
  resetTimer();
})();
