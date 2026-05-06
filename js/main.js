/* ═══════════════════════════════════════════════════════
   Serenity Travel & Tours — MSC Cruises 2026/2027
   main.js
   Replace YOUR_FORM_ID with your Formspree form ID.
   Get one free at https://formspree.io
═══════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var FORMSPREE_URL = 'https://formspree.io/f/YOUR_FORM_ID';
  var NAV_SCROLL_THRESHOLD = 60;
  var HEADER_OFFSET = 80;

  // ── Utility ──────────────────────────────────────────

  function debounce(fn, ms) {
    var t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }

  function scrollToElement(el) {
    var top = el.getBoundingClientRect().top + window.pageYOffset - HEADER_OFFSET;
    window.scrollTo({ top: top, behavior: 'smooth' });
  }

  // ── Navigation ───────────────────────────────────────

  function setupStickyNav() {
    var header = document.getElementById('site-header');
    if (!header) return;

    function onScroll() {
      if (window.pageYOffset > NAV_SCROLL_THRESHOLD) {
        header.classList.add('nav--scrolled');
      } else {
        header.classList.remove('nav--scrolled');
      }
    }

    window.addEventListener('scroll', debounce(onScroll, 10), { passive: true });
    onScroll();
  }

  function setupMobileNav() {
    var hamburger = document.getElementById('nav-hamburger');
    var navLinks  = document.getElementById('nav-links');
    if (!hamburger || !navLinks) return;

    function closeMenu() {
      hamburger.classList.remove('is-open');
      navLinks.classList.remove('is-open');
      hamburger.setAttribute('aria-expanded', 'false');
    }

    hamburger.addEventListener('click', function () {
      var open = navLinks.classList.toggle('is-open');
      hamburger.classList.toggle('is-open', open);
      hamburger.setAttribute('aria-expanded', String(open));
    });

    navLinks.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', closeMenu);
    });

    document.addEventListener('click', function (e) {
      if (!hamburger.contains(e.target) && !navLinks.contains(e.target)) {
        closeMenu();
      }
    });
  }

  function setupSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach(function (anchor) {
      anchor.addEventListener('click', function (e) {
        var id = anchor.getAttribute('href').slice(1);
        if (!id) return;
        var target = document.getElementById(id);
        if (!target) return;
        e.preventDefault();
        scrollToElement(target);
      });
    });
  }

  // ── Conditional Form Fields ──────────────────────────

  function toggleGroup(groupId, show) {
    var group = document.getElementById(groupId);
    if (!group) return;
    group.classList.toggle('is-hidden', !show);
    group.setAttribute('aria-hidden', String(!show));
    group.querySelectorAll('input, select, textarea').forEach(function (el) {
      el.disabled = !show;
    });
    if (!show) {
      group.querySelectorAll('input, textarea').forEach(function (el) {
        el.value = '';
      });
      group.querySelectorAll('.form__error').forEach(function (el) {
        el.textContent = '';
      });
      group.querySelectorAll('.has-error').forEach(function (el) {
        el.classList.remove('has-error');
      });
    }
  }

  function setupConditionalFields() {
    var partyGroup = document.getElementById('fs-party');
    if (!partyGroup) return;

    partyGroup.querySelectorAll('input[name="party-type"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        toggleGroup('children-ages-group', radio.value === 'family');
        toggleGroup('group-size-group', radio.value === 'group');
      });
    });
  }

  // ── Validation ───────────────────────────────────────

  function getErrorSpan(field) {
    var parent = field.closest('.form__group') || field.parentElement;
    return parent ? parent.querySelector('.form__error') : null;
  }

  function showError(field, msg, errorEl) {
    var el = errorEl || getErrorSpan(field);
    if (el) el.textContent = msg;
    if (field) field.classList.add('has-error');
  }

  function clearError(field, errorEl) {
    var el = errorEl || getErrorSpan(field);
    if (el) el.textContent = '';
    if (field) field.classList.remove('has-error');
  }

  function isEmpty(val) {
    return !val || val.trim() === '';
  }

  function validateEmail(val) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val.trim());
  }

  function validatePhone(val) {
    return /^[\d\s\+\-\(\)]{7,20}$/.test(val.trim());
  }

  function validateSingleField(name, value, isRequired) {
    if (name === 'email') {
      if (isEmpty(value)) return 'Please enter your email address.';
      if (!validateEmail(value)) return 'Please enter a valid email address.';
    } else if (name === 'phone') {
      if (isEmpty(value)) return 'Please enter your phone number.';
      if (!validatePhone(value)) return 'Please enter a valid phone number.';
    } else if (name === 'full-name') {
      if (isEmpty(value)) return 'Please enter your full name.';
      if (value.trim().length < 2) return 'Name must be at least 2 characters.';
    } else if (isRequired && isEmpty(value)) {
      return 'This field is required.';
    }
    return null;
  }

  function validateForm(form) {
    var errors = [];

    // Text/email/tel/number/textarea inputs
    var inputs = form.querySelectorAll('input[type="text"], input[type="email"], input[type="tel"], input[type="number"], select, textarea');
    inputs.forEach(function (field) {
      if (field.disabled) return;
      var required = field.hasAttribute('aria-required') || field.required;
      var msg = validateSingleField(field.name, field.value, required);
      if (msg) {
        showError(field, msg);
        errors.push(field);
      }
    });

    // Radio groups — required ones
    var radioGroups = {
      'date-flexibility': { errorId: 'date-flexibility-error', msg: 'Please select your date flexibility.' },
      'cruise-duration':  { errorId: 'cruise-duration-error',  msg: 'Please select a cruise duration.'   },
      'party-type':       { errorId: 'party-type-error',       msg: 'Please select who is travelling.'   },
      'cabin-tier':       { errorId: 'cabin-tier-error',       msg: 'Please select a cabin experience.'  }
    };
    Object.keys(radioGroups).forEach(function (groupName) {
      var info    = radioGroups[groupName];
      var checked = form.querySelector('input[name="' + groupName + '"]:checked');
      var errorEl = document.getElementById(info.errorId);
      if (!checked) {
        if (errorEl) errorEl.textContent = info.msg;
        errors.push(errorEl);
      } else {
        if (errorEl) errorEl.textContent = '';
      }
    });

    // Destination checkboxes — at least one required
    var destChecked = form.querySelectorAll('input[name="destinations"]:checked');
    var destError   = document.getElementById('destinations-error');
    if (destChecked.length === 0) {
      if (destError) destError.textContent = 'Please select at least one destination.';
      errors.push(destError);
    } else {
      if (destError) destError.textContent = '';
    }

    return errors;
  }

  function clearAllErrors(form) {
    form.querySelectorAll('.form__error').forEach(function (el) { el.textContent = ''; });
    form.querySelectorAll('.has-error').forEach(function (el) { el.classList.remove('has-error'); });
  }

  function setupLiveValidation(form) {
    form.querySelectorAll('input:not([type="radio"]):not([type="checkbox"]), select, textarea').forEach(function (field) {
      field.addEventListener('blur', function () {
        if (field.disabled) return;
        var required = field.hasAttribute('aria-required') || field.required;
        var msg = validateSingleField(field.name, field.value, required);
        if (msg) {
          showError(field, msg);
        } else {
          clearError(field);
        }
      });
      field.addEventListener('input', function () {
        if (field.classList.contains('has-error')) clearError(field);
      });
    });
  }

  // ── Form Data Collection ─────────────────────────────

  function collectFormData(form) {
    var data = {};

    // Simple fields
    ['full-name', 'email', 'phone', 'contact-method',
     'departure-month', 'departure-port',
     'cabin-count', 'children-ages', 'group-size',
     'dietary', 'referral', 'notes'].forEach(function (name) {
      var el = form.querySelector('[name="' + name + '"]');
      if (el && !el.disabled) data[name] = el.value.trim();
    });

    // Radio groups
    ['date-flexibility', 'cruise-duration', 'party-type', 'cabin-tier', 'budget-pp'].forEach(function (name) {
      var checked = form.querySelector('input[name="' + name + '"]:checked');
      data[name] = checked ? checked.value : '';
    });

    // Checkbox arrays
    ['destinations', 'special-interests'].forEach(function (name) {
      var checked = form.querySelectorAll('input[name="' + name + '"]:checked');
      data[name] = Array.from(checked).map(function (el) { return el.value; });
    });

    // Newsletter
    var newsletter = form.querySelector('input[name="newsletter"]');
    data['newsletter'] = newsletter && newsletter.checked ? 'yes' : 'no';

    return data;
  }

  // ── Form Submission ──────────────────────────────────

  function setupFormSubmit(form) {
    var submitBtn   = document.getElementById('submit-btn');
    var successEl   = document.getElementById('form-success');
    var errorBanner = document.getElementById('form-error-banner');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      clearAllErrors(form);

      var errors = validateForm(form);
      if (errors.length > 0) {
        // Scroll to first error
        var first = errors[0];
        if (first && first.getBoundingClientRect) {
          scrollToElement(first);
        }
        return;
      }

      var data = collectFormData(form);

      // Loading state
      submitBtn.classList.add('is-loading');
      submitBtn.disabled = true;
      if (errorBanner) errorBanner.hidden = true;

      fetch(FORMSPREE_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify(data)
      })
      .then(function (res) {
        if (res.ok) {
          // Hide form fields, show success
          form.querySelectorAll('fieldset, .form__submit-area').forEach(function (el) {
            el.style.display = 'none';
          });
          if (successEl) {
            successEl.hidden = false;
            scrollToElement(successEl);
          }
        } else {
          return res.json().then(function (body) {
            throw new Error(body.error || 'Submission failed');
          });
        }
      })
      .catch(function (err) {
        console.error('Enquiry submission error:', err);
        if (errorBanner) {
          errorBanner.hidden = false;
          scrollToElement(errorBanner);
        }
      })
      .finally(function () {
        submitBtn.classList.remove('is-loading');
        submitBtn.disabled = false;
      });
    });
  }

  // ── Init ─────────────────────────────────────────────

  function init() {
    setupStickyNav();
    setupMobileNav();
    setupSmoothScroll();

    var form = document.getElementById('enquiry-form');
    if (form) {
      setupConditionalFields();
      setupLiveValidation(form);
      setupFormSubmit(form);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
