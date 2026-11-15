
/* ============================================================
   FOR DM — An Agency | main.js (jQuery + custom scripts)
   ============================================================ */

$(document).ready(function () {
    var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $.fx.off = prefersReducedMotion;

    /* ---------- 0. FOOTER YEAR ---------- */
    $('#footerYear').text(new Date().getFullYear());

    /* ---------- 1. BRAND LOADER ---------- */
    $('#preloader').fadeOut(250, function () {
        $(this).remove();
        heroIntro();
    });

    /* ---------- 2. CUSTOM CURSOR (desktop) ---------- */
    if (window.matchMedia('(pointer: fine)').matches) {
        var $dot = $('#cursor-dot');
        $(document).on('mousemove', function (e) {
            $dot.css({ left: e.clientX, top: e.clientY });
        });
        $('a, button, .work-card, .showreel-frame, .service-card').on('mouseenter', function () {
            $dot.addClass('grow');
        }).on('mouseleave', function () {
            $dot.removeClass('grow');
        });
    }

    /* ---------- 3. NAVBAR SCROLL STATE + BACK TO TOP ---------- */
    $(window).on('scroll', function () {
        var scroll = $(window).scrollTop();
        if (scroll > 60) {
            $('.site-nav').addClass('scrolled');
            $('#toTop').addClass('show');
        } else {
            $('.site-nav').removeClass('scrolled');
            $('#toTop').removeClass('show');
        }
    }).trigger('scroll');

    $('#toTop').on('click', function () {
        $('html, body').animate({ scrollTop: 0 }, 800);
    });

    /* ---------- 4. PRIMARY NAVIGATION ---------- */
    // The fullscreen menu was removed; Story, Services and Work now live in the fixed navbar.

    /* ---------- 5. SMOOTH SCROLL FOR ANCHORS ---------- */
    $('a[href^="#"]').on('click', function (e) {
        var target = document.getElementById(this.getAttribute('href').slice(1));
        if (target) {
            e.preventDefault();
            $('html, body').stop().animate({
                scrollTop: $(target).offset().top - $('.site-nav').outerHeight() - 16
            }, 600);
        }
    });

    $('#services a.service-card').on('click', function () {
        $('#services a.service-card').removeClass('is-selected').removeAttr('aria-current');
        $(this).addClass('is-selected').attr('aria-current', 'true');
    });
    function revealSelectedService() {
        var selectedService = document.getElementById(window.location.hash.slice(1));
        if (selectedService && $(selectedService).is('.services-detail .service-card')) {
            $(selectedService).closest('.reveal').addClass('in');
        }
    }
    revealSelectedService();
    $(window).on('hashchange', revealSelectedService);

    /* ---------- 6. HERO INTRO ANIMATION ---------- */
    function heroIntro() {
        $('.hero h1 .line span').each(function (i) {
            $(this).delay(i * 160).animate({ opacity: 1 }, 0, function () {
                $(this).css('transform', 'translateY(0)').css('transition', 'transform 1s cubic-bezier(.22,.61,.36,1)');
            });
        });
        $('.hero .hero-eyebrow, .hero .hero-sub, .hero .hero-quote, .hero .hero-btns, .hero .hero-meta')
            .addClass('in');
    }

    /* ---------- 7. SCROLL REVEAL (IntersectionObserver) ---------- */
    var revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting) {
                $(entry.target).addClass('in');
                revealObserver.unobserve(entry.target);
            }
        });
    }, { threshold: 0.12 });
    $('.reveal, .reveal-left, .reveal-right').each(function () {
        revealObserver.observe(this);
    });

    /* ---------- 8. STAT COUNTERS ---------- */
    var counted = false;
    var statObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
            if (entry.isIntersecting && !counted) {
                counted = true;
                $('.stat-num span').each(function () {
                    var $el = $(this);
                    var target = parseInt($el.data('target'), 10);
                    $({ val: 0 }).animate({ val: target }, {
                        duration: 1800,
                        easing: 'swing',
                        step: function (now) {
                            $el.text(Math.floor(now));
                        }
                    });
                });
            }
        });
    }, { threshold: 0.4 });
    if ($('.stat-num').length) statObserver.observe(document.querySelector('.stats-band'));

    /* ---------- 9. VIDEO MODAL ---------- */
    var $modal = $('#videoModal');
    var $video = $modal.find('video');

    function openVideo(src) {
        $video.attr('src', src);
        $modal.addClass('open');
        $('body').css('overflow', 'hidden');
        $video.get(0).play().catch(function () { /* autoplay policies */ });
    }
    function closeVideo() {
        $video.get(0).pause();
        $video.removeAttr('src');
        $video.get(0).load();
        $modal.removeClass('open');
        $('body').css('overflow', '');
    }
    $('.showreel-trigger').on('click keydown', function (e) {
        if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        openVideo($(this).data('video'));
    });
    $('.video-modal .vm-close, .video-modal').on('click', function (e) {
        if (e.target === this || $(e.target).hasClass('vm-close') || $(e.target).closest('.vm-close').length) {
            closeVideo();
        }
    });
    $(document).on('keydown', function (e) {
        if (e.key === 'Escape') {
            if ($modal.hasClass('open')) closeVideo();
        }
    });

    /* ---------- 10. WORK CARD TILT (desktop) ---------- */
    if (window.matchMedia('(pointer: fine)').matches && !prefersReducedMotion) {
        $('.work-card').each(function () {
            var $card = $(this);
            $card.on('mousemove', function (e) {
                var r = this.getBoundingClientRect();
                var x = e.clientX - r.left - r.width / 2;
                var y = e.clientY - r.top - r.height / 2;
                $card.css('transform', 'translateY(-8px) perspective(900px) rotateX(' + (-y / 28) + 'deg) rotateY(' + (x / 28) + 'deg)');
            });
            $card.on('mouseleave', function () {
                $card.css('transform', 'translateY(0) perspective(900px) rotateX(0) rotateY(0)');
            });
        });
    }

    /* ---------- 11. CONTACT FORM ---------- */
    // Static site: there is no server to send mail. Set CONTACT_FORM_ENDPOINT to a
    // form backend such as https://formspree.io or https://web3forms.com to post the
    // form over fetch; until then submissions fall back to opening the visitor's mail app.
    var CONTACT_FORM_ENDPOINT = '';
    var SUCCESS_MESSAGE = 'Thank you! Your message has been sent. We\'ll be in touch to discuss your next chapter.';

    function showFormSuccess($form, message) {
        $('#formSuccess').removeClass('error').text(message).slideDown(300);
        $form[0].reset();
        setTimeout(function () { $('#formSuccess').slideUp(300); }, 6000);
    }
    function showFormError(message) {
        $('#formSuccess').text(message).addClass('error').slideDown(300);
    }

    $('#contactForm').on('submit', function (e) {
        e.preventDefault();

        var $form = $(this);
        var valid = true;

        $form.find('[required]').each(function () {
            if (!$(this).val().trim()) {
                valid = false;
                $(this).css('border-color', '#E74C3C');
            } else {
                $(this).css('border-color', 'var(--border)');
            }
        });

        var email = $('#cfEmail').val();
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            valid = false;
            $('#cfEmail').css('border-color', '#E74C3C');
        }

        if (!valid) return;

        // Honeypot: bots that fill the hidden field get a fake success, nothing is sent.
        if ($form.find('[name="Website"]').val()) {
            showFormSuccess($form, SUCCESS_MESSAGE);
            return;
        }

        var $btn = $form.find('button[type="submit"]');
        var originalHtml = $btn.html();
        $btn.prop('disabled', true).html('<i class="fa-solid fa-circle-notch fa-spin"></i> Sending...');

        if (CONTACT_FORM_ENDPOINT) {
            fetch(CONTACT_FORM_ENDPOINT, {
                method: 'POST',
                body: new FormData($form[0]),
                headers: { 'Accept': 'application/json' }
            })
                .then(function (response) {
                    if (!response.ok) throw new Error('Unable to send your message.');
                    showFormSuccess($form, SUCCESS_MESSAGE);
                })
                .catch(function (error) {
                    showFormError(error.message || 'We could not send your message. Please try again later.');
                })
                .finally(function () {
                    $btn.prop('disabled', false).html(originalHtml);
                });
        } else {
            var subject = encodeURIComponent('New Enquiry Received');
            var body = encodeURIComponent(
                'From: Mr. ' + $('#cfName').val() + '\n' +
                'Phone: ' + $('#cfPhone').val() + '\n' +
                'Enquiry: ' + $('#cfMsg').val()
            );
            window.location.href = 'mailto:info@fordmagency.com?subject=' + subject + '&body=' + body;
            showFormSuccess($form, 'Thank you! Your email app should now open with your message ready to send.');
            $btn.prop('disabled', false).html(originalHtml);
        }
    });

    var imageDialog = document.getElementById('workImageModal');
    if (imageDialog) {
        var $imageDialog = $(imageDialog);
        var $previews = $imageDialog.find('.work-image-previews');
        var $imageCaption = $imageDialog.find('p');
        var imageTrigger;
        var previousOverflow;
        var $galleryItems = $();
        var previewIndex = 0;

        function showPreviewImage(index) {
            previewIndex = (index + $galleryItems.length) % $galleryItems.length;
            var $item = $galleryItems.eq(previewIndex);
            var $images = $item.find('img');
            $imageCaption.text($item.closest('.reference-work-card').find('h3').text() +
                ' (' + (previewIndex + 1) + ' / ' + $galleryItems.length + ')');
            $previews.find('img').off('error');
            $previews.empty().toggleClass('is-paired', $images.length === 2);
            $images.each(function () {
                var $image = $(this);
                var $figure = $('<figure>').appendTo($previews);
                $('<img>').attr({ alt: $image.attr('alt'), decoding: 'async' })
                    .on('error', function () {
                        if (!imageDialog.open || !this.isConnected) return;
                        $(this).hide();
                        $('<figcaption>').attr('role', 'alert')
                            .text('Unable to load ' + $image.attr('alt') + '. Close the preview and try again.')
                            .appendTo($figure);
                    })
                    .appendTo($figure).attr('src', $image.prop('src'));
            });
        }

        $('.work-reference-section .reference-work-image').has('img').each(function () {
            var $trigger = $(this);
            var $image = $trigger.find('img').first();
            $trigger.attr({
                role: 'button',
                tabindex: '0',
                'aria-haspopup': 'dialog',
                'aria-controls': 'workImageModal',
                'aria-label': 'Enlarge ' + $image.attr('alt')
            });
        }).on('click keydown', function (e) {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            e.preventDefault();
            imageTrigger = this;
            if (previousOverflow === undefined) previousOverflow = document.body.style.overflow;
            $galleryItems = $(this).closest('.tab-pane').find('.reference-work-image').has('img');
            $imageDialog.find('.work-image-nav').prop('hidden', $galleryItems.length < 2);
            imageDialog.showModal();
            showPreviewImage($galleryItems.index(this));
            document.body.style.overflow = 'hidden';
        });

        $imageDialog.find('.work-image-close').on('click', function () {
            imageDialog.close();
        });
        $imageDialog.find('.work-image-prev').on('click', function () {
            showPreviewImage(previewIndex - 1);
        });
        $imageDialog.find('.work-image-next').on('click', function () {
            showPreviewImage(previewIndex + 1);
        });
        $imageDialog.on('keydown', function (e) {
            if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                showPreviewImage(previewIndex + (e.key === 'ArrowLeft' ? -1 : 1));
            }
        });
        $imageDialog.on('click', function (e) {
            if (e.target !== imageDialog) return;
            var bounds = imageDialog.getBoundingClientRect();
            if (e.clientX < bounds.left || e.clientX > bounds.right || e.clientY < bounds.top || e.clientY > bounds.bottom) {
                imageDialog.close();
            }
        }).on('close', function () {
            if (imageDialog.open) return;
            document.body.style.overflow = previousOverflow;
            previousOverflow = undefined;
            $previews.find('img').off('error');
            $previews.empty();
            if (imageTrigger) imageTrigger.focus();
        });
    }

    /* ---------- 12. WORK PAGE FILTERS ---------- */
    $('.video-reference-card video').on('play', function () {
        var playingVideo = this;
        $('.video-reference-card video').not(playingVideo).each(function () {
            this.pause();
        });
    });

    function selectWorkTab($btn) {
        if ($btn.hasClass('active')) return;
        var $target = $($btn.data('target'));
        if (!$target.length) return;

        $target.siblings('.tab-pane').find('video').each(function () {
            this.pause();
        });
        $btn.addClass('active').attr('aria-selected', 'true')
            .siblings().removeClass('active').attr('aria-selected', 'false');
        $target.siblings('.tab-pane').removeClass('show active');
        $target.addClass('active');
        void $target[0].offsetWidth; // reflow so the fade transition plays
        $target.addClass('show');
    }

    $('#workTabs').on('click', 'button[data-target]', function () {
        selectWorkTab($(this));
    });

    function revealWorkAnchor() {
        var hash = window.location.hash;
        var $button = $('#workTabs button[data-target]').filter(function () {
            return $(this).attr('data-target') === hash;
        });
        if (!$button.length) return;
        selectWorkTab($button);
        requestAnimationFrame(function () {
            document.getElementById(hash.slice(1)).scrollIntoView({
                behavior: prefersReducedMotion ? 'instant' : 'smooth',
                block: 'start'
            });
        });
    }
    revealWorkAnchor();
    $(window).on('hashchange', revealWorkAnchor);

    /* ---------- 13. PARALLAX GLOW ORBS ---------- */
    if (!prefersReducedMotion) {
        $(window).on('mousemove', function (e) {
            var mx = e.clientX / $(window).width() - 0.5;
            var my = e.clientY / $(window).height() - 0.5;
            $('.hero-glow.g1').css('transform', 'translate(' + mx * 40 + 'px,' + my * 40 + 'px)');
            $('.hero-glow.g2').css('transform', 'translate(' + mx * -30 + 'px,' + my * -30 + 'px)');
        });
    }
});
