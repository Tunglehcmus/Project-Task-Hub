package net.nta7.taskwidget.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import net.nta7.taskwidget.data.Prefs
import net.nta7.taskwidget.data.Summary
import net.nta7.taskwidget.data.TaskRepository
import net.nta7.taskwidget.data.TaskRow
import net.nta7.taskwidget.widget.updateAllWidgets

/** Single screen-state holder over [TaskRepository], shared by all tabs. */
class AppViewModel(app: Application) : AndroidViewModel(app) {

    private val repo = TaskRepository(app)

    private val _configured = MutableStateFlow(Prefs.isConfigured(app))
    val configured: StateFlow<Boolean> = _configured.asStateFlow()

    private val _summary = MutableStateFlow<Summary?>(null)
    val summary: StateFlow<Summary?> = _summary.asStateFlow()

    private val _tasks = MutableStateFlow<List<TaskRow>>(emptyList())
    val tasks: StateFlow<List<TaskRow>> = _tasks.asStateFlow()

    // Active tasks (overdue-first) for the Today + Calendar tabs, independent of
    // the Tasks-tab status filter.
    private val _today = MutableStateFlow<List<TaskRow>>(emptyList())
    val today: StateFlow<List<TaskRow>> = _today.asStateFlow()

    // All tasks (every status) for the Kanban board + Calendar/Gantt views.
    private val _board = MutableStateFlow<List<TaskRow>>(emptyList())
    val board: StateFlow<List<TaskRow>> = _board.asStateFlow()

    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading.asStateFlow()

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error.asStateFlow()

    private val _filter = MutableStateFlow<String?>(null) // null = active (not_started+in_progress)
    val filter: StateFlow<String?> = _filter.asStateFlow()

    private val _selected = MutableStateFlow<TaskRow?>(null)
    val selected: StateFlow<TaskRow?> = _selected.asStateFlow()

    private val _toast = MutableSharedFlow<String>(replay = 0, extraBufferCapacity = 4)
    val toast: SharedFlow<String> = _toast.asSharedFlow()

    private fun toast(msg: String) {
        _toast.tryEmit(msg)
    }

    fun refreshAll() {
        if (!Prefs.isConfigured(getApplication())) {
            _configured.value = false
            return
        }
        _configured.value = true
        viewModelScope.launch {
            _loading.value = true
            _error.value = null
            try {
                val active = repo.activeSortedByDue()
                _today.value = active
                _tasks.value = if (_filter.value == null) active else repo.tasksByStatus(_filter.value)
                _board.value = repo.boardTasks()
                _summary.value = repo.summary()
                // keep widgets in step with what the app shows
                repo.refreshSnapshot()
                updateAllWidgets(getApplication())
            } catch (e: Exception) {
                _error.value = e.message ?: "Lỗi tải dữ liệu"
            } finally {
                _loading.value = false
            }
        }
    }

    fun setFilter(status: String?) {
        _filter.value = status
        viewModelScope.launch {
            _loading.value = true
            try {
                loadTasksInternal()
            } catch (e: Exception) {
                _error.value = e.message
            } finally {
                _loading.value = false
            }
        }
    }

    /** Lazy-load the full board for Kanban/Calendar if it isn't ready yet. */
    fun ensureBoard() {
        if (_board.value.isNotEmpty() || !Prefs.isConfigured(getApplication())) return
        viewModelScope.launch {
            try {
                _board.value = repo.boardTasks()
            } catch (e: Exception) {
                _error.value = e.message
            }
        }
    }

    private suspend fun loadTasksInternal() {
        val f = _filter.value
        _tasks.value = if (f == null) {
            repo.activeSortedByDue()
        } else {
            repo.tasksByStatus(f)
        }
    }

    fun loadTask(id: Long) {
        viewModelScope.launch {
            try {
                _selected.value = repo.getTask(id)
            } catch (e: Exception) {
                _error.value = e.message
            }
        }
    }

    fun clearSelected() {
        _selected.value = null
    }

    fun complete(id: Long) = mutate("Đã hoàn thành") { repo.complete(id) }
    fun start(id: Long) = mutate("Đã chuyển sang Đang làm") { repo.setStatus(id, "in_progress") }
    fun reopen(id: Long) = mutate("Đã mở lại") { repo.setStatus(id, "not_started") }
    fun cancel(id: Long) = mutate("Đã huỷ") { repo.cancel(id, null) }

    fun create(title: String) {
        if (title.isBlank()) return
        mutate("Đã tạo việc") { repo.create(title.trim()) }
    }

    private fun mutate(okMsg: String, block: suspend () -> TaskRow) {
        viewModelScope.launch {
            try {
                val updated = block()
                _selected.value?.let { if (it.id == updated.id) _selected.value = updated }
                toast(okMsg)
                val active = repo.activeSortedByDue()
                _today.value = active
                _tasks.value = if (_filter.value == null) active else repo.tasksByStatus(_filter.value)
                _board.value = repo.boardTasks()
                _summary.value = repo.summary()
                repo.refreshSnapshot()
                updateAllWidgets(getApplication())
            } catch (e: Exception) {
                toast(e.message ?: "Thao tác thất bại")
            }
        }
    }

    /** Persist settings, verify the token, then load. Returns via toast. */
    fun saveSettings(base: String, token: String) {
        Prefs.setApiBase(getApplication(), base)
        Prefs.setToken(getApplication(), token)
        viewModelScope.launch {
            try {
                val me = repo.verifyToken()
                _configured.value = true
                toast("Đã kết nối: ${me.user.name ?: me.user.username ?: "owner"}")
                refreshAll()
            } catch (e: Exception) {
                _configured.value = Prefs.isConfigured(getApplication())
                toast(e.message ?: "Token không hợp lệ")
            }
        }
    }
}
