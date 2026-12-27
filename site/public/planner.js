(function () {
  var parent1El = document.getElementById("parent1");
  var parent2El = document.getElementById("parent2");
  var bedtimeEl = document.getElementById("bedtime");
  var waketimeEl = document.getElementById("waketime");
  var splitStyleEl = document.getElementById("splitStyle");
  var customSplitWrap = document.getElementById("customSplitWrap");
  var customSplitEl = document.getElementById("customSplit");
  var feedingModeEl = document.getElementById("feedingMode");
  var swapBtn = document.getElementById("swapBtn");
  var copyBtn = document.getElementById("copyBtn");
  var printBtn = document.getElementById("printBtn");
  var statusMsg = document.getElementById("statusMsg");
  var nightSummary = document.getElementById("nightSummary");
  var sleepCards = document.getElementById("sleepCards");
  var scheduleBody = document.getElementById("scheduleBody");

  if (!parent1El || !scheduleBody) return;

  var swapped = false;
  var lastPlainText = "";

  function parseMinutes(hhmm) {
    var parts = (hhmm || "00:00").split(":");
    var h = parseInt(parts[0], 10) || 0;
    var m = parseInt(parts[1], 10) || 0;
    return h * 60 + m;
  }

  function formatTime(totalMinutes) {
    var mins = ((totalMinutes % 1440) + 1440) % 1440;
    var h24 = Math.floor(mins / 60);
    var m = mins % 60;
    var period = h24 >= 12 ? "PM" : "AM";
    var h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    var mStr = m < 10 ? "0" + m : String(m);
    return h12 + ":" + mStr + " " + period;
  }

  function formatDuration(mins) {
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    if (h === 0) return m + " min";
    if (m === 0) return h + (h === 1 ? " hr" : " hrs");
    return h + " hr " + m + " min";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function feedingNote(mode, onDuty, resting, isLast, endTimeStr) {
    var handoff = isLast
      ? "Morning handoff at " + endTimeStr + "."
      : "Handoff to " + resting + " at " + endTimeStr + ".";
    if (mode === "bottle") {
      return onDuty + " is on call for bottle or pumped-milk feeds and diapers. " + resting + " is off duty. " + handoff;
    }
    if (mode === "nursing") {
      return "If one parent is nursing, the on-duty partner handles the rest of the handoff so the nursing parent can go back to rest. On duty: " + onDuty + ". Off duty: " + resting + ". " + handoff;
    }
    return onDuty + " is on call for this block. " + resting + " is off duty. Parents take turns. " + handoff;
  }

  function buildSchedule() {
    var p1Name = (parent1El.value || "").trim() || "Parent A";
    var p2Name = (parent2El.value || "").trim() || "Parent B";
    var first = swapped ? p2Name : p1Name;
    var second = swapped ? p1Name : p2Name;

    var startMin = parseMinutes(bedtimeEl.value);
    var endMin = parseMinutes(waketimeEl.value);
    if (endMin <= startMin) {
      endMin += 1440;
    }
    var totalNight = endMin - startMin;
    if (totalNight < 120) {
      totalNight = 120;
      endMin = startMin + 120;
    }

    var style = splitStyleEl.value;
    var mode = feedingModeEl.value;
    customSplitWrap.classList.toggle("hidden", style !== "custom");

    var boundaries = [startMin];
    if (style === "two") {
      var mid = startMin + Math.round(totalNight / 2);
      boundaries.push(mid, endMin);
    } else if (style === "three") {
      var b1 = startMin + Math.round(totalNight / 3);
      var b2 = startMin + Math.round((totalNight * 2) / 3);
      boundaries.push(b1, b2, endMin);
    } else {
      var customMin = parseMinutes(customSplitEl.value);
      if (customMin <= startMin) {
        customMin += 1440;
      }
      if (customMin <= startMin + 30 || customMin >= endMin - 30) {
        customMin = startMin + Math.round(totalNight / 2);
      }
      boundaries.push(customMin, endMin);
    }

    var shifts = [];
    var restTotals = {};
    restTotals[first] = 0;
    restTotals[second] = 0;
    var restWindows = {};
    restWindows[first] = [];
    restWindows[second] = [];

    for (var i = 0; i < boundaries.length - 1; i++) {
      var s = boundaries[i];
      var e = boundaries[i + 1];
      var dur = e - s;
      var onDuty = i % 2 === 0 ? first : second;
      var resting = i % 2 === 0 ? second : first;
      restTotals[resting] += dur;
      restWindows[resting].push(formatTime(s) + " to " + formatTime(e));
      shifts.push({
        index: i + 1,
        startStr: formatTime(s),
        endStr: formatTime(e),
        durationStr: formatDuration(dur),
        onDuty: onDuty,
        resting: resting,
        note: feedingNote(mode, onDuty, resting, i === boundaries.length - 2, formatTime(e))
      });
    }

    nightSummary.textContent =
      "Night window: " +
      formatTime(startMin) +
      " to " +
      formatTime(endMin) +
      " (" +
      formatDuration(totalNight) +
      ", " +
      shifts.length +
      " shifts). This plan is only for scheduling parents' rest.";

    sleepCards.innerHTML = [first, second]
      .map(function (name) {
        var windows = restWindows[name].length ? restWindows[name].join(", ") : "None";
        return (
          '<div class="card">' +
          "<h3>" +
          escapeHtml(name) +
          "</h3>" +
          "<p><strong>Off-duty rest:</strong> " +
          escapeHtml(formatDuration(restTotals[name])) +
          "</p>" +
          '<p class="muted" style="margin-bottom:0;">Off-duty window: ' +
          escapeHtml(windows) +
          "</p>" +
          "</div>"
        );
      })
      .join("");

    scheduleBody.innerHTML = shifts
      .map(function (sh) {
            return (
              "<tr>" +
              '<td data-label="Shift"><strong>Shift ' +
              sh.index +
              "</strong></td>" +
              '<td data-label="Time window">' +
              escapeHtml(sh.startStr) +
              " to " +
              escapeHtml(sh.endStr) +
              '<br><span class="pill">' +
              escapeHtml(sh.durationStr) +
              "</span></td>" +
              '<td data-label="On duty"><span class="pill pill-on">' +
              escapeHtml(sh.onDuty) +
              "</span></td>" +
              '<td data-label="Off duty">' +
              escapeHtml(sh.resting) +
              "</td>" +
              '<td data-label="Handoff note">' +
              escapeHtml(sh.note) +
              "</td>" +
              "</tr>"
            );
      })
      .join("");

    var lines = [
      "Newborn Night Shift Schedule (" + formatTime(startMin) + " to " + formatTime(endMin) + ")",
      "Scheduling parents' rest only. Not medical advice.",
      first + " off-duty rest: " + formatDuration(restTotals[first]) + " (" + restWindows[first].join(", ") + ")",
      second + " off-duty rest: " + formatDuration(restTotals[second]) + " (" + restWindows[second].join(", ") + ")",
      ""
    ];
    shifts.forEach(function (sh) {
      lines.push(
        "Shift " +
          sh.index +
          " (" +
          sh.startStr +
          " to " +
          sh.endStr +
          ", " +
          sh.durationStr +
          "): On duty = " +
          sh.onDuty +
          " | Off duty = " +
          sh.resting
      );
      lines.push("  Note: " + sh.note);
    });
    lines.push("");
    lines.push("Planned with PNF Baby (https://pnfbaby.com/night-shift-planner)");
    lastPlainText = lines.join("\n");
  }

  [parent1El, parent2El, bedtimeEl, waketimeEl, splitStyleEl, customSplitEl, feedingModeEl].forEach(function (el) {
    el.addEventListener("input", function () {
      statusMsg.textContent = "";
      buildSchedule();
    });
    el.addEventListener("change", function () {
      statusMsg.textContent = "";
      buildSchedule();
    });
  });

  swapBtn.addEventListener("click", function () {
    swapped = !swapped;
    buildSchedule();
    statusMsg.textContent = "Swapped who goes first.";
  });

  copyBtn.addEventListener("click", function () {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(lastPlainText).then(
        function () {
          statusMsg.textContent = "Schedule copied to clipboard.";
        },
        function () {
          statusMsg.textContent = "Copy blocked by the browser. Use Print, or select the table.";
        }
      );
    } else {
      statusMsg.textContent = "Clipboard not available. Use Print, or select the table.";
    }
  });

  printBtn.addEventListener("click", function () {
    window.print();
  });

  buildSchedule();
})();
