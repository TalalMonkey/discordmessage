// Discord Chat Deletion Tool
class DiscordChatDeleter {
    constructor() {
        this.init();
    }

    init() {
        this.bindEvents();
        this.setupModals();
    }

    bindEvents() {
        // Delete button click
        document.getElementById('deleteBtn').addEventListener('click', () => {
            this.handleDeleteClick();
        });

        // Modal events
        document.getElementById('cancelBtn').addEventListener('click', () => {
            this.hideModal('confirmModal');
        });

        document.getElementById('confirmDeleteBtn').addEventListener('click', () => {
            this.confirmDelete();
        });

        document.getElementById('closeSuccessBtn').addEventListener('click', () => {
            this.hideModal('successModal');
        });

        document.getElementById('closeErrorBtn').addEventListener('click', () => {
            this.hideModal('errorModal');
        });

        // Close modals when clicking outside
        window.addEventListener('click', (event) => {
            if (event.target.classList.contains('modal')) {
                event.target.style.display = 'none';
            }
        });

        // Enter key support for inputs
        document.getElementById('userToken').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.handleDeleteClick();
        });

        document.getElementById('userId').addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.handleDeleteClick();
        });
    }

    setupModals() {
        // Initialize modal elements
        this.confirmModal = document.getElementById('confirmModal');
        this.successModal = document.getElementById('successModal');
        this.errorModal = document.getElementById('errorModal');
    }

    handleDeleteClick() {
        const userToken = document.getElementById('userToken').value.trim();
        const userId = document.getElementById('userId').value.trim();
        const chatType = document.getElementById('chatType').value;
        const reason = document.getElementById('reason').value.trim();

        // Validation
        if (!userToken) {
            this.showError('يرجى إدخال توكن Discord الخاص بك');
            return;
        }

        if (!userId) {
            this.showError('يرجى إدخال معرف المستخدم');
            return;
        }

        if (!this.isValidUserId(userId)) {
            this.showError('معرف المستخدم غير صحيح. يجب أن يكون أرقام فقط');
            return;
        }

        // Show confirmation modal
        this.showConfirmModal(userId, chatType);
    }

    showConfirmModal(userId, chatType) {
        document.getElementById('modalUserId').textContent = userId;
        document.getElementById('modalChatType').textContent = this.getChatTypeText(chatType);
        this.confirmModal.style.display = 'block';
    }

    async confirmDelete() {
        const userToken = document.getElementById('userToken').value.trim();
        const userId = document.getElementById('userId').value.trim();
        const chatType = document.getElementById('chatType').value;
        const reason = document.getElementById('reason').value.trim();

        this.hideModal('confirmModal');
        
        try {
            // Show loading state
            this.showLoading();

            // Attempt to delete chat
            const result = await this.deleteDiscordChat(userToken, userId, chatType, reason);

            if (result.success) {
                this.showSuccessModal(userId, chatType, result);
            } else {
                this.showError(result.error || 'حدث خطأ أثناء حذف المحادثة');
            }
        } catch (error) {
            console.error('Error:', error);
            this.showError('حدث خطأ غير متوقع: ' + error.message);
        } finally {
            this.hideLoading();
        }
    }

    async deleteDiscordChat(userToken, userId, chatType, reason) {
        try {
            console.log('بدء عملية حذف المحادثة...');
            
            // Discord API endpoints
            const baseUrl = 'https://discord.com/api/v9';
            
            // First, get current user info to verify token
            const currentUserResponse = await fetch(`${baseUrl}/users/@me`, {
                method: 'GET',
                headers: {
                    'Authorization': userToken,
                    'Content-Type': 'application/json',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });

            if (!currentUserResponse.ok) {
                throw new Error(`Token غير صحيح: ${currentUserResponse.status}`);
            }

            const currentUser = await currentUserResponse.json();
            console.log('تم التحقق من التوكن، المستخدم:', currentUser.username);
            
            // Get user's direct messages
            this.updateProgress(10, 'جاري البحث عن قنوات المحادثات...');
            
            const dmResponse = await fetch(`${baseUrl}/users/@me/channels`, {
                method: 'GET',
                headers: {
                    'Authorization': userToken,
                    'Content-Type': 'application/json',
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });

            if (!dmResponse.ok) {
                throw new Error(`خطأ في جلب قنوات المحادثات: ${dmResponse.status}`);
            }

            const channels = await dmResponse.json();
            console.log('تم العثور على', channels.length, 'قناة محادثة');
            
            // Find DM channel with the specified user
            const dmChannel = channels.find(channel => 
                channel.type === 1 && channel.recipients && 
                channel.recipients.some(recipient => recipient.id === userId)
            );

            if (!dmChannel) {
                return {
                    success: false,
                    error: 'لم يتم العثور على محادثة خاصة مع هذا المستخدم'
                };
            }

            console.log('تم العثور على قناة المحادثة:', dmChannel.id);
            this.updateProgress(20, 'تم العثور على قناة المحادثة، جاري جلب الرسائل...');

            // Get messages from the channel
            let allMessages = [];
            let lastMessageId = null;
            const messageLimit = 100;
            
            // Fetch messages in batches
            for (let i = 0; i < 10; i++) {
                const url = lastMessageId 
                    ? `${baseUrl}/channels/${dmChannel.id}/messages?limit=${messageLimit}&before=${lastMessageId}`
                    : `${baseUrl}/channels/${dmChannel.id}/messages?limit=${messageLimit}`;
                
                const messagesResponse = await fetch(url, {
                    method: 'GET',
                    headers: {
                        'Authorization': userToken,
                        'Content-Type': 'application/json',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    }
                });

                if (!messagesResponse.ok) {
                    console.warn(`فشل في جلب الرسائل من الدفعة ${i + 1}:`, messagesResponse.status);
                    break;
                }

                const messages = await messagesResponse.json();
                
                if (messages.length === 0) {
                    break;
                }
                
                allMessages = allMessages.concat(messages);
                lastMessageId = messages[messages.length - 1].id;
                
                this.updateProgress(20 + (i * 5), `تم جلب ${allMessages.length} رسالة...`);
                
                // Small delay between requests
                await this.delay(300);
            }

            console.log(`تم العثور على ${allMessages.length} رسالة في المحادثة`);
            this.updateProgress(70, `تم العثور على ${allMessages.length} رسالة، جاري الحذف...`);

            if (allMessages.length === 0) {
                return {
                    success: true,
                    deletedCount: 0,
                    message: 'لا توجد رسائل في هذه المحادثة'
                };
            }

            // Delete messages one by one
            let deletedCount = 0;
            const totalMessages = allMessages.length;
            
            for (let i = 0; i < allMessages.length; i++) {
                const message = allMessages[i];
                const progress = 70 + Math.round((i / totalMessages) * 25);
                
                this.updateProgress(progress, `جاري حذف الرسالة ${i + 1} من ${totalMessages}`);
                
                try {
                    const deleteResponse = await fetch(`${baseUrl}/channels/${dmChannel.id}/messages/${message.id}`, {
                        method: 'DELETE',
                        headers: {
                            'Authorization': userToken,
                            'Content-Type': 'application/json',
                            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                        }
                    });

                    if (deleteResponse.ok) {
                        deletedCount++;
                        console.log(`تم حذف الرسالة: ${message.id}`);
                    } else {
                        console.warn(`فشل في حذف الرسالة ${message.id}: ${deleteResponse.status}`);
                    }

                    // Rate limiting delay
                    await this.delay(500);
                } catch (error) {
                    console.warn(`فشل في حذف الرسالة ${message.id}:`, error);
                }
            }

            this.updateProgress(95, 'تم حذف الرسائل، جاري محاولة حذف القناة...');

            // Try to delete the DM channel
            let channelDeleted = false;
            try {
                const deleteChannelResponse = await fetch(`${baseUrl}/channels/${dmChannel.id}`, {
                    method: 'DELETE',
                    headers: {
                        'Authorization': userToken,
                        'Content-Type': 'application/json',
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                    }
                });

                if (deleteChannelResponse.ok) {
                    channelDeleted = true;
                    console.log('تم حذف قناة المحادثة بالكامل');
                } else {
                    console.warn('لا يمكن حذف قناة المحادثة:', deleteChannelResponse.status);
                }
            } catch (error) {
                console.warn('لا يمكن حذف قناة المحادثة:', error);
            }

            this.updateProgress(100, 'تم الانتهاء من العملية');

            // Log the deletion
            this.logDeletion(userId, chatType, reason, deletedCount, channelDeleted);

            return {
                success: true,
                deletedCount: deletedCount,
                channelDeleted: channelDeleted,
                message: channelDeleted 
                    ? `تم حذف المحادثة بالكامل (${deletedCount} رسالة + القناة)`
                    : `تم حذف ${deletedCount} رسالة بنجاح`
            };

        } catch (error) {
            console.error('خطأ في Discord API:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    getChatTypeText(chatType) {
        const types = {
            'dm': 'رسالة خاصة (DM)',
            'group': 'مجموعة خاصة'
        };
        return types[chatType] || chatType;
    }

    isValidUserId(userId) {
        // Discord user IDs are 17-19 digit numbers
        return /^\d{17,19}$/.test(userId);
    }

    showSuccessModal(userId, chatType, result) {
        document.getElementById('successUserId').textContent = userId;
        document.getElementById('successChatType').textContent = this.getChatTypeText(chatType);
        document.getElementById('deletionTime').textContent = new Date().toLocaleString('ar-SA');
        
        // Update success message with more details
        const successMessage = document.querySelector('#successModal .modal-body p');
        if (successMessage) {
            successMessage.textContent = result.message;
        }
        
        this.successModal.style.display = 'block';
    }

    showError(message) {
        document.getElementById('errorMessage').textContent = message;
        this.errorModal.style.display = 'block';
    }

    hideModal(modalId) {
        document.getElementById(modalId).style.display = 'none';
    }

    showLoading() {
        const deleteBtn = document.getElementById('deleteBtn');
        deleteBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري البحث عن الرسائل...';
        deleteBtn.disabled = true;
    }

    hideLoading() {
        const deleteBtn = document.getElementById('deleteBtn');
        deleteBtn.innerHTML = '<i class="fas fa-trash"></i> حذف المحادثة';
        deleteBtn.disabled = false;
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    updateProgress(percentage, message) {
        const deleteBtn = document.getElementById('deleteBtn');
        if (deleteBtn) {
            deleteBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${message} (${percentage}%)`;
        }
        
        console.log(`${message} (${percentage}%)`);
    }

    logDeletion(userId, chatType, reason, deletedCount, channelDeleted = false) {
        const log = {
            timestamp: new Date().toISOString(),
            userId: userId,
            chatType: chatType,
            reason: reason || 'لا يوجد سبب محدد',
            deletedCount: deletedCount,
            channelDeleted: channelDeleted,
            userAgent: navigator.userAgent
        };

        // Store in localStorage for history
        const history = JSON.parse(localStorage.getItem('deletionHistory') || '[]');
        history.push(log);
        localStorage.setItem('deletionHistory', JSON.stringify(history));

        console.log('تم تسجيل العملية:', log);
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new DiscordChatDeleter();
    
    // Add helpful console messages
    console.log('%cDiscord Chat Deletion Tool', 'color: #7289da; font-size: 20px; font-weight: bold;');
    console.log('%c⚠️ تحذير: هذه الأداة للاستخدام التعليمي فقط', 'color: #ffc107; font-size: 14px;');
    console.log('%cاستخدمها على مسؤوليتك الخاصة', 'color: #dc3545; font-size: 12px;');
});

// Security features
window.addEventListener('beforeunload', (e) => {
    // Clear sensitive data when leaving
    const userToken = document.getElementById('userToken');
    if (userToken && userToken.value) {
        userToken.value = '';
    }
});

// Prevent right-click context menu
document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
});

// Keyboard shortcuts
document.addEventListener('keydown', (e) => {
    // Ctrl+Enter to submit
    if (e.ctrlKey && e.key === 'Enter') {
        e.preventDefault();
        document.getElementById('deleteBtn').click();
    }
    
    // Escape to close modals
    if (e.key === 'Escape') {
        const openModals = document.querySelectorAll('.modal[style*="block"]');
        openModals.forEach(modal => {
            modal.style.display = 'none';
        });
    }
});
