/* eslint-disable prefer-template */
//-----------------------------------------------------------
/**
 * Chart Stats – client-side script (constant logic).
 * Loaded by makeChartSummaryHTML() and called with data via initChartStats(tagData, yesNoData, tags, yesNoHabits, config).
 * Originally in chartStats.js generateClientScript(); extracted by @Cursor for @jgclark.
 * 
 * Note: this file is run as a script in an HTMLView window, _so DO NOT USE TYPE ANNOTATIONS, or IMPORTs_.
 * 
 * Last updated: 2026-09-25 for v1.2.0 by @jgclark
 */
//-----------------------------------------------------------

(function() {
  'use strict'

  /**
   * Re-run chart summary for the period currently shown in the window.
   * @param {string} periodArg - Period code, or customRange|from|to
   */
  function runChartSummaryCommand(periodArg) {
    const pluginID = 'jgclark.Summaries'
    const command = 'chartSummaryStats'
    const url = 'noteplan://x-callback-url/runPlugin?pluginID=' + encodeURIComponent(pluginID) + '&command=' + encodeURIComponent(command) + '&arg0=' + encodeURIComponent(periodArg)
    const link = document.createElement('a')
    link.href = url
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    setTimeout(function() {
      document.body.removeChild(link)
    }, 100)
  }

  /**
   * NotePlan hides an HTMLView rather than destroying it (from v3.21.0), so data goes stale until the window is shown again.
   * Dashboard and Projects listen for onViewDidAppear to refresh, and onViewWillDisappear when the view is hidden.
   * The first show is ignored: reload only after the view has been hidden.
   */
  let chartViewWasHidden = false
  window.addEventListener('onViewWillDisappear', function() {
    console.log('Habit & Summary Charts: onViewWillDisappear')
    chartViewWasHidden = true
  })
  window.addEventListener('onViewDidAppear', function() {
    if (!chartViewWasHidden) {
      console.log('Habit & Summary Charts: onViewDidAppear on first show, so not refreshing')
      return
    }
    console.log('Habit & Summary Charts: onViewDidAppear after being hidden, so refreshing')
    chartViewWasHidden = false
    refreshChartsAfterReappear()
  })

  function refreshChartsAfterReappear() {
    const select = document.getElementById('period-select')
    if (!select) return
    const period = select.value
    if (period === 'customRange') {
      const fromInput = document.getElementById('custom-from-date')
      const toInput = document.getElementById('custom-to-date')
      const fromDate = fromInput ? fromInput.value : ''
      const toDate = toInput ? toInput.value : ''
      if (!fromDate || !toDate || fromDate > toDate) return
      runChartSummaryCommand('customRange|' + fromDate + '|' + toDate)
      return
    }
    if (period && typeof period === 'string') runChartSummaryCommand(period)
  }

  /**
   * Period dropdown + custom range must be on window as soon as this script loads.
   * initChartStats runs only after Chart.js is available (deferred), so inline onclick/onchange
   * would otherwise call undefined until charts finished initializing.
   */
  window.updatePeriod = function() {
    const select = document.getElementById('period-select')
    if (!select) {
      alert('Error: Could not find period selector')
      return
    }
    const period = select.value
    const summaryLabel = document.getElementById('period-summary-label')
    const customControls = document.getElementById('custom-range-controls')
    const isCustomRange = period === 'customRange'
    if (summaryLabel) summaryLabel.classList.toggle('hidden', isCustomRange)
    if (customControls) customControls.classList.toggle('hidden', !isCustomRange)
    if (isCustomRange) return

    if (period && typeof period === 'string') {
      runChartSummaryCommand(period)
    } else {
      alert('Please select a valid period')
    }
  }

  window.generateCustomRange = function() {
    const fromInput = document.getElementById('custom-from-date')
    const toInput = document.getElementById('custom-to-date')
    if (!fromInput || !toInput) {
      alert('Error: Could not find custom date controls')
      return
    }
    const fromDate = fromInput.value
    const toDate = toInput.value
    if (!fromDate || !toDate) {
      alert('Please select both start and end dates')
      return
    }
    if (fromDate > toDate) {
      alert('Start date must be before or equal to end date')
      return
    }
    runChartSummaryCommand('customRange|' + fromDate + '|' + toDate)
  }

  /**
   * Open Habits and Summaries plugin preferences via hidden command.
   * Same x-callback pattern as period reload (works in HTMLView without the Reviews bridge).
   */
  window.openPluginSettings = function() {
    const pluginID = 'jgclark.Summaries'
    const command = 'Habits+Summaries: open plugin settings'
    const url = 'noteplan://x-callback-url/runPlugin?pluginID=' + encodeURIComponent(pluginID) + '&command=' + encodeURIComponent(command)
    const link = document.createElement('a')
    link.href = url
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    setTimeout(function() {
      document.body.removeChild(link)
    }, 100)
  }

  window.initChartStats = function(tagData, yesNoData, tags, yesNoHabits, config) {
    const colors = config.colors
    // Canvas needs a real hex; plugin passes theme-based grid/axis color (fallback dark #52535B)
    const gridColor = config.chartGridColor || '#52535B'
    const axisTextColor = config.chartAxisTextColor || '#52535B'

    function formatTime(decimalHours) {
      const hours = Math.floor(decimalHours) % 24
      const minutes = Math.round((decimalHours % 1) * 60)
      return String(hours) + ':' + String(minutes).padStart(2, '0')
    }

    function formatChartNumber(value, minimumFractionDigits, maximumFractionDigits) {
      const n = Number(value)
      if (!Number.isFinite(n)) return '0'
      const locale = config.locale || undefined
      const minFD = minimumFractionDigits == null ? 0 : minimumFractionDigits
      const maxFD = maximumFractionDigits == null ? minFD : maximumFractionDigits
      try {
        return new Intl.NumberFormat(locale, {
          useGrouping: true,
          minimumFractionDigits: minFD,
          maximumFractionDigits: maxFD,
        }).format(n)
      } catch (e) {
        return new Intl.NumberFormat('en-US', {
          useGrouping: true,
          minimumFractionDigits: minFD,
          maximumFractionDigits: maxFD,
        }).format(n)
      }
    }

    function isTimeTag(tag) {
      return config.timeTags.includes(tag)
    }

    function isTotalTag(tag) {
      return config.totalTags.includes(tag)
    }

    function isAverageTag(tag) {
      return Array.isArray(config.averageTags) && config.averageTags.includes(tag)
    }

    function isCountTag(tag) {
      return Array.isArray(config.countTags) && config.countTags.includes(tag)
    }

    window.toggleFilters = function() {
      const content = document.getElementById('habit-filters')
      const icon = document.getElementById('filter-toggle-icon')
      content.classList.toggle('collapsed')
      icon.classList.toggle('collapsed')
      const isCollapsed = content.classList.contains('collapsed')
      localStorage.setItem('filtersCollapsed', isCollapsed ? 'true' : 'false')
    }

    // Set initial theme for this window based on NotePlan's current theme mode
    // (mode is detected on the plugin side using the same approach as helpers/NPThemeToCSS)
    if (config && config.currentThemeMode === 'light') {
      document.body.classList.add('light-theme')
    }

    const filtersCollapsed = localStorage.getItem('filtersCollapsed')
    if (filtersCollapsed === 'true') {
      const content = document.getElementById('habit-filters')
      const icon = document.getElementById('filter-toggle-icon')
      if (content) content.classList.add('collapsed')
      if (icon) icon.classList.add('collapsed')
    }

    function calculateMovingAverage(data, windowSize) {
      windowSize = windowSize ?? 7
      if (!data || !Array.isArray(data)) return []
      const result = []
      for (let i = 0; i < data.length; i++) {
        if (i < windowSize - 1) {
          result.push(null)
        } else {
          let sum = 0
          for (let j = 0; j < windowSize; j++) {
            sum += Number(data[i - j]) || 0
          }
          result.push(sum / windowSize)
        }
      }
      return result
    }

    /**
     * Return YYYY-MM-DD of the Monday of the week containing the given date string.
     * Week is Monday–Sunday. dateStr must be 'YYYY-MM-DD'.
     */
    function getMondayOfWeek(dateStr) {
      const d = new Date(dateStr + 'T12:00:00')
      const day = d.getDay()
      const daysSinceMonday = (day + 6) % 7
      d.setDate(d.getDate() - daysSinceMonday)
      const y = d.getFullYear()
      const m = String(d.getMonth() + 1).padStart(2, '0')
      const dayOfMonth = String(d.getDate()).padStart(2, '0')
      return y + '-' + m + '-' + dayOfMonth
    }

    /**
     * One dataset array per calendar week (Monday–Sunday), each with values only in that week (null elsewhere).
     * Segments are only included when the week has at least one non-zero, non-empty value.
     * If dates is missing or length differs from data, falls back to fixed 7-day chunks (still skipping all-zero weeks).
     */
    function calculatePeriodAverageSegments(data, dates, windowSize) {
      windowSize = windowSize ?? 7
      const segments = []
      const hasNonZero = (v) => v != null && !Number.isNaN(v) && Number(v) > 0

      if (!dates || dates.length !== data.length) {
        for (let periodStart = 0; periodStart < data.length; periodStart += windowSize) {
          const periodEnd = Math.min(periodStart + windowSize, data.length)
          const slice = data.slice(periodStart, periodEnd)
          if (!slice.some(hasNonZero)) continue
          const sum = slice.reduce((acc, val) => acc + (Number(val) || 0), 0)
          const avg = slice.length > 0 ? sum / slice.length : null
          const segment = new Array(data.length).fill(null)
          for (let i = periodStart; i < periodEnd; i++) segment[i] = avg
          segments.push(segment)
        }
        return segments
      }

      const weekToIndices = {}
      for (let i = 0; i < dates.length; i++) {
        const mon = getMondayOfWeek(dates[i])
        if (!weekToIndices[mon]) weekToIndices[mon] = []
        weekToIndices[mon].push(i)
      }
      const sortedMondays = Object.keys(weekToIndices).sort()
      for (const mon of sortedMondays) {
        const indices = weekToIndices[mon]
        const slice = indices.map(function(i) { return data[i] })
        if (!slice.some(hasNonZero)) continue
        const sum = slice.reduce((acc, val) => acc + (Number(val) || 0), 0)
        const avg = slice.length > 0 ? sum / slice.length : null
        const segment = new Array(data.length).fill(null)
        for (let k = 0; k < indices.length; k++) segment[indices[k]] = avg
        segments.push(segment)
      }
      return segments
    }

    const averageType = (config.averageType === 'none' || config.averageType === 'moving' || config.averageType === 'weekly')
      ? config.averageType
      : 'moving'
    const avgLineLabel = averageType === 'weekly' ? 'weekly avg' : '7-day moving avg'

    // Display stats (count/total/average) are computed on the plugin side (chartStats.js); we only update the DOM here.
    const tagDisplayStats = config.tagDisplayStats || []
    tagDisplayStats.forEach(function(stat, i) {
      const avgValueEl = document.getElementById('avg-value-' + i)
      if (avgValueEl) avgValueEl.textContent = stat.avgDisplay
      else console.log('avg-value-[' + i + '] not found')
      const totalValueEl = document.getElementById('total-value-' + i)
      if (totalValueEl) totalValueEl.textContent = stat.totalDisplay
      else console.log('total-value-' + i + ' not found')
      const avgEl = document.getElementById('avg' + i)
      if (avgEl) avgEl.textContent = stat.avgLineText
      const headerStatAvgEl = document.getElementById('chart-header-avg-value-' + i)
      if (headerStatAvgEl) headerStatAvgEl.textContent = stat.avgDisplay
      const headerStatTotalEl = document.getElementById('chart-header-total-value-' + i)
      if (headerStatTotalEl) headerStatTotalEl.textContent = stat.totalDisplay
      if (stat.daysCount !== undefined) {
        const headerStatDaysEl = document.getElementById('chart-header-days-value-' + i)
        if (headerStatDaysEl) headerStatDaysEl.textContent = formatChartNumber(stat.daysCount, 0, 0)
      }
    })

    /**
     * True if the series has at least one positive data point.
     * Missing data are returned as 0 by the backend, so we treat any value > 0 as "has data".
     */
    function hasAnyDataPoints(data) {
      if (!data || !Array.isArray(data)) return false
      return data.some(function(v) {
        const n = Number(v)
        return !Number.isNaN(n) && n > 0
      })
    }

    const charts = []

    tags.forEach((tag, index) => {
      const canvas = document.getElementById('chart' + index)
      if (!canvas) return
      const data = tagData.counts[tag]
      const wrapper = document.getElementById('wrapper' + index)
      const headerMetrics = wrapper ? wrapper.querySelector('.chart-header-metrics') : null
      const chartContainer = wrapper ? wrapper.querySelector('.chart-container') : null

      if (!hasAnyDataPoints(data)) {
        if (chartContainer) chartContainer.style.display = 'none'
        if (headerMetrics) {
          headerMetrics.innerHTML = '<span class="chart-no-data-message">No data in this period</span>'
        }
        return
      }

      const ctx = canvas.getContext('2d')
      const avgData = averageType === 'moving'
        ? calculateMovingAverage(data)
        : null
      const avgSegments = averageType === 'weekly' ? calculatePeriodAverageSegments(data, tagData.rawDates) : null
      const nonZeroConfig = config.nonZeroTags[tag]
      // Use hard min/max (not suggestedMin/Max): days without a value are plotted as 0,
      // and Chart.js only applies a suggested bound if no data point lies beyond it,
      // so suggestedMin would always be overridden by those 0s.
      const hasMin = nonZeroConfig && typeof nonZeroConfig.min === 'number'
      const hasMax = nonZeroConfig && typeof nonZeroConfig.max === 'number'
      const yAxisConfig = {
        beginAtZero: !hasMin,
        min: hasMin ? nonZeroConfig.min : undefined,
        max: hasMax ? nonZeroConfig.max : undefined
      }
      const colorIndex = index % colors.length
      const color = colors[colorIndex]

      const datasets = [
        {
          type: 'bar',
          label: tag,
          data: data,
          backgroundColor: color.bg,
          borderColor: color.border,
          borderWidth: 1,
          barPercentage: 0.9,
          categoryPercentage: 0.95,
          order: 2
        }
      ]
      if (isAverageTag(tag) && averageType === 'moving' && avgData) {
        datasets.push({
          type: 'line',
          label: avgLineLabel,
          data: avgData,
          borderColor: color.border,
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          pointHoverRadius: 4,
          tension: 0.3,
          order: 1
        })
      }
      if (isAverageTag(tag) && averageType === 'weekly' && avgSegments && avgSegments.length > 0) {
        avgSegments.forEach(function(segmentData) {
          datasets.push({
            type: 'line',
            label: avgLineLabel,
            data: segmentData,
            borderColor: color.border,
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 0,
            pointHoverRadius: 4,
            tension: 0,
            order: 1
          })
        })
      }

      const chart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: tagData.dates,
          datasets: datasets
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { intersect: false, mode: 'index' },
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: 'rgba(28, 28, 30, 0.95)',
              titleColor: '#f5f5f7',
              bodyColor: '#f5f5f7',
              borderColor: '#3a3a3c',
              borderWidth: 1,
              padding: 12,
              titleFont: { size: 13, weight: '600' },
              bodyFont: { size: 12 },
              callbacks: {
                title: function(context) {
                  const dataIndex = context[0] && context[0].dataIndex
                  const titles = tagData.tooltipTitles
                  if (titles && dataIndex >= 0 && dataIndex < titles.length) return titles[dataIndex]
                  return (tagData.dates && tagData.dates[dataIndex]) || ''
                },
                label: function(context) {
                  const value = context.parsed.y
                  if (context.datasetIndex === 0) {
                    if (isTimeTag(tag) && value > 0) return tag + ': ' + formatTime(value)
                    return tag + ': ' + formatChartNumber(value, 1, 1)
                  }
                  if (value !== null) {
                    if (isTimeTag(tag)) return avgLineLabel + ': ' + formatTime(value)
                    return avgLineLabel + ': ' + formatChartNumber(value, 1, 1)
                  }
                  return null
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false, color: gridColor },
              ticks: { maxRotation: 45, minRotation: 45, font: { size: 10 }, color: axisTextColor }
            },
            y: {
              ...yAxisConfig,
              ticks: {
                font: { size: 10 },
                color: axisTextColor,
                callback: function(value) {
                  if (isTimeTag(tag) && value > 0) return formatTime(value)
                  return formatChartNumber(value, 0, 2)
                }
              },
              grid: { color: gridColor }
            }
          }
        }
      })
      charts.push(chart)
    })

    document.querySelectorAll('.tag-checkbox').forEach((checkbox, index) => {
      checkbox.addEventListener('change', function(e) {
        const wrapper = document.getElementById('wrapper' + index)
        const avgStat = document.getElementById('avg-stat-' + index)
        const totalStat = document.getElementById('total-stat-' + index)
        const avgSelector = document.getElementById('avg-select-' + index)
        const totalSelector = document.getElementById('total-select-' + index)
        if (e.target.checked) {
          wrapper.style.display = 'block'
          if (avgSelector.checked) avgStat.style.display = 'block'
          if (totalSelector.checked) totalStat.style.display = 'block'
        } else {
          wrapper.style.display = 'none'
          avgStat.style.display = 'none'
          totalStat.style.display = 'none'
        }
      })
    })

    document.querySelectorAll('.avg-selector').forEach((checkbox, index) => {
      checkbox.addEventListener('change', function(e) {
        const stat = document.getElementById('avg-stat-' + index)
        const tagCheckbox = document.getElementById('tag' + index)
        if (e.target.checked && tagCheckbox.checked) stat.style.display = 'block'
        else stat.style.display = 'none'
      })
    })

    document.querySelectorAll('.total-selector').forEach((checkbox, index) => {
      checkbox.addEventListener('change', function(e) {
        const stat = document.getElementById('total-stat-' + index)
        const tagCheckbox = document.getElementById('tag' + index)
        if (e.target.checked && tagCheckbox.checked) stat.style.display = 'block'
        else stat.style.display = 'none'
      })
    })

    function calculateCompletionRate(data) {
      const total = data.length
      const completed = data.filter(val => val === 1).length
      return total > 0 ? Math.round((completed / total) * 100) : 0
    }

    function calculateStreak(data) {
      let streak = 0
      for (let i = data.length - 2; i >= 0; i--) {
        if (data[i] === 1) streak++
        else break
      }
      return streak
    }



    function createYesNoHeatmapSection() {
      const row = document.getElementById('yesno-heatmap-section')
      if (!row) return

      row.innerHTML = ''
      yesNoHabits.forEach((habit, index) => {
        const data = yesNoData.counts[habit]
        const dates = yesNoData.dates
        // const yesColor = '#32d74b'
        // const noColor = '#992e2e'
        const completionRate = calculateCompletionRate(data)
        const streak = calculateStreak(data)

        const label = document.createElement('span')
        label.className = 'yesno-habit-label'
        label.textContent = habit
        row.appendChild(label)

        const grid = document.createElement('div')
        grid.className = 'heatmap-grid'
        data.forEach((value, i) => {
          const cell = document.createElement('div')
          cell.className = 'heatmap-cell ' + (value === 1 ? 'completed' : 'incomplete')
          cell.title = dates[i] + ': ' + (value === 1 ? 'Completed' : 'Not completed')
          grid.appendChild(cell)
        })
        row.appendChild(grid)

        const statCompletion = document.createElement('span')
        statCompletion.className = 'yesno-habit-stat-completion'
        statCompletion.textContent = formatChartNumber(completionRate, 0, 0) + '%'
        row.appendChild(statCompletion)

        const statStreak = document.createElement('span')
        statStreak.className = 'yesno-habit-stat-streak'
        statStreak.textContent = 'streak: ' + formatChartNumber(streak, 0, 0)
        row.appendChild(statStreak)
        // container.appendChild(row)
      })
    }

    createYesNoHeatmapSection()

  }
})()
